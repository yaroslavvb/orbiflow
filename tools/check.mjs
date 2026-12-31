#!/usr/bin/env node
// check.mjs — the built page, driven as a person would, in headless Chrome.
//   node tools/check.mjs                     build once into a temp dir and run checks in parallel across workers
//   node tools/check.mjs --serve-dir <dir>   serve a prebuilt directory (verifying manifest/digests)
//   node tools/check.mjs --prebuilt [dir]    same as --serve-dir (defaults to docs/)
//   node tools/check.mjs --manifest <file>   verify served bytes and loaded stamp against this manifest JSON
//   node tools/check.mjs --url <url>         a live copy (GitHub Pages; on Spacesheep the page sits in a frame: pass the content origin's url)
//   node tools/check.mjs --jobs <n>          worker processes (1 runs in-process sequentially)
//   node tools/check.mjs --filter <substr>   run sections matching substring(s)
//   node tools/check.mjs --filter-exact <n>  run sections matching exact name(s)
//   node tools/check.mjs --section-id <id>   run sections matching exact section ID(s)
//   node tools/check.mjs --list              list section names
//   node tools/check.mjs --list-json         list section metadata as JSON
//   node tools/check.mjs --timing            print top 15 slowest sections at end
// Prints each section's name ("# <name>"), then one line per check, structured JSONL records, and exits:
// 0 = all passed, 1 = check failure(s), 2 = invalid run / build mismatch / worker crash / empty selection.
// tools/ratchet.mjs runs this and refuses a failure that test/check-baseline.json does not name.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { formatHostLoad, startHostLoad } from './lib/host-load.mjs';
import {
  PLAN_SCHEMA, SECTION_SCHEMA, RUN_SCHEMA, PLAN_MARKER, SECTION_MARKER, RUN_MARKER, keyOf, sha256Hex, stampOfHtml,
  manifestFromDir, verifyManifestFiles, aggregateErrors,
} from './lib/ratchet.mjs';
import {
  base, SECTIONS, browser, failed, count, unjudged, currentSection, currentPhase, checkRecords, errorRecords,
  globalErrorRecords, notePageErrMeta, errors, recordError, resetSectionState, lineBuf, ok, setBase, setBrowser,
  setCurrentSection, setCurrentPhase,
} from './check/harness.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(fileURLToPath(import.meta.url)), repoRoot = path.join(here, '..'), root = path.join(repoRoot, 'docs');
const args = process.argv.slice(2), opt = {}, filters = [], exactFilters = [], sectionIdFilters = [];
let listOnly = false, listJson = false, isWorker = false, showTiming = false, noMinify = false, skipGen = false;
/** The options that take a value. Any other is refused: a call with `--help`, or with a slip in it, ran all of the suite, hundreds of sections in as many browsers as the machine has room for. */
const TAKES = ['url', 'serve-dir', 'manifest', 'jobs', 'server-url', 'run-id', 'pass', 'worker-id', 'result-json', 'device-profile'];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--list') listOnly = true;
  else if (a === '--list-json') listJson = true;
  else if (a === '--worker') isWorker = true;
  else if (a === '--timing') showTiming = true;
  else if (a === '--no-minify') noMinify = true;
  else if (a === '--skip-gen') skipGen = true;
  else if (a === '--filter') filters.push(args[++i] || '');
  else if (a === '--filter-exact') exactFilters.push(args[++i] || '');
  else if (a === '--section-id') sectionIdFilters.push(args[++i] || '');
  else if (a === '-j' || a === '--jobs') opt.jobs = args[++i];
  else if (a === '--prebuilt') {
    const next = args[i + 1];
    opt.prebuilt = next && !next.startsWith('-') ? args[++i] : true;
  } else if (TAKES.includes(a.replace(/^--/, '')) && a.startsWith('--')) opt[a.slice(2)] = args[++i];
  else if (a.startsWith('-')) { console.error(`check.mjs has no option ${a}; the head of the file names what it has`); process.exit(2); }
  else filters.push(a);
}

setBase(opt['server-url'] || opt.url || '');

// ---- Registered test sections ----

// The sections stand in files of their own, tools/check/<area>/<name>.mjs, loaded in their order by the registry,
// tools/check/sections.mjs: the order they register in is the order of --list, of the workers' numbers and of the output.
await import('./check/sections.mjs');

// ---- coordinator / worker pool runner
async function launchBrowser() {
  const { chromium } = await loadPlaywright();
  const b = await chromium.launch({
    executablePath: resolveChromeBin(),
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'],
  });
  // A wheel that these checks drive (page.mouse.wheel) comes to the page as one notch of a mouse's wheel, whatever
  // its deltas (the old wheelDeltaY is 120). Since his note of Mon 7 Dec 2026, 10:14, a mouse's wheel zooms, and the
  // checks written before it mean two fingers on a trackpad. So in every page a driven wheel is given the old count a
  // trackpad has (three to the pixel), unless the page says to take it as it comes (window.__fnWheelAsIs: the
  // section of that note).
  // Since his note of 21:28 the same day, three to the pixel ON a notch (40 px, 80, 120: what a mouse's notch sped
  // up gives too) is taken for what told last, a mouse's on a page where nothing has told. A hand on a trackpad has
  // told by then: its swipe begins with a few pixels. These driven wheels begin at their full size, so where their
  // count lands on a notch it is put one off it, as no mouse's is: a driven wheel is two fingers, whatever its size.
  // (The section of that note makes its own events, as a Mac gives them.)
  const newContext = b.newContext.bind(b);
  b.newContext = async (ctxOpts, ...rest) => {
    const { stranger = false, ...own } = ctxOpts && typeof ctxOpts === 'object' ? ctxOpts : {};
    const cx = await newContext({ ...own, serviceWorkers: 'block' }, ...rest);
    // (a browser that was here before, with another build: every text is new to its card, and what a motion is drawn with comes by itself, a second after the first picture. A `stranger` has it only once a picture has moved: src/fluid-gl-compile.js, bringOwed)
    if (!stranger) await cx.addInitScript(() => { try { if (!localStorage.getItem('orbiflow.card')) localStorage.setItem('orbiflow.card', JSON.stringify({ browser: navigator.userAgent, met: ['of another build'] })); } catch { /* a frame that may keep nothing */ } });
    const origNewPage = cx.newPage.bind(cx);
    cx.newPage = async (...pa) => {
      const pg = await origNewPage(...pa);
      try {
        const cdp = await cx.newCDPSession(pg);
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      } catch { /* non-CDP or closed */ }
      pg.on('console', (m) => {
        if (m.type() === 'error' && !/favicon/.test(m.text())) {
          notePageErrMeta({ kind: 'console.error', message: m.text(), stack: '', location: typeof m.location === 'function' ? m.location() : null, ts: Date.now() });
        }
      });
      pg.on('pageerror', (e) => {
        notePageErrMeta({ kind: 'pageerror', message: e.message, stack: e.stack || '', location: null, ts: Date.now() });
      });
      return pg;
    };
    await cx.addInitScript(() => {
      window.addEventListener('wheel', (ev) => {
        if (window.__fnWheelAsIs || !ev.isTrusted) return;
        const off = (v) => (v && v % 120 === 0 ? v + 1 : v);
        try { Object.defineProperty(ev, 'wheelDeltaY', { value: off(-3 * ev.deltaY) }); Object.defineProperty(ev, 'wheelDeltaX', { value: off(-3 * ev.deltaX) }); } catch { /* as it comes */ }
      }, { capture: true });
    });
    return cx;
  };
  return b;
}

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function startServer(serveDir, manifest = null) {
  const absDir = path.resolve(serveDir);
  const indexHtml = fs.readFileSync(path.join(absDir, 'index.html'));
  const assetMap = new Map();
  const swPath = path.join(absDir, 'orbiflow-coi-sw.js');
  if (fs.existsSync(swPath)) assetMap.set('/orbiflow-coi-sw.js', { body: fs.readFileSync(swPath), mime: MIME_BY_EXT['.js'] });
  if (manifest && manifest.files && typeof manifest.files === 'object') {
    for (const rel of Object.keys(manifest.files)) {
      if (rel === 'index.html') continue;
      const fp = path.join(absDir, rel);
      if (fs.existsSync(fp)) {
        const ext = path.extname(rel).toLowerCase();
        assetMap.set('/' + rel.replace(/^\/+/, ''), { body: fs.readFileSync(fp), mime: MIME_BY_EXT[ext] || 'application/octet-stream' });
      }
    }
  }
  const noCacheHeaders = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
    Expires: '0',
  };
  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    const asset = assetMap.get(urlPath);
    if (asset) {
      res.writeHead(200, { 'Content-Type': asset.mime, ...noCacheHeaders });
      res.end(asset.body);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...noCacheHeaders });
    res.end(indexHtml);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${port}/index.html`,
      });
    });
  });
}

async function verifyServedBuild(browserInstance, targetUrl, expectedManifest, workerId = 'main') {
  const reasons = [];
  let httpSha256 = null;
  let browserSha256 = null;
  let loadedBuild = null;
  let loadedBuildTs = null;
  let swControlled = false;
  const assetDigests = {};

  try {
    const resp = await fetch(targetUrl, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
    if (!resp.ok) {
      reasons.push(`HTTP GET ${targetUrl} returned ${resp.status}`);
    } else {
      const buf = Buffer.from(await resp.arrayBuffer());
      httpSha256 = sha256Hex(buf);
      const htmlStamp = stampOfHtml(buf.toString('utf8'));
      if (expectedManifest?.indexSha256 && httpSha256 !== expectedManifest.indexSha256) {
        reasons.push(`served HTTP index.html digest mismatch: expected ${expectedManifest.indexSha256.slice(0, 12)}, got ${httpSha256.slice(0, 12)}`);
      }
      if (expectedManifest?.bundleStamp?.build && htmlStamp.build !== expectedManifest.bundleStamp.build) {
        reasons.push(`served HTML build stamp mismatch: expected ${expectedManifest.bundleStamp.build}, got ${htmlStamp.build}`);
      }
      if (expectedManifest?.bundleStamp?.buildTs && htmlStamp.buildTs !== expectedManifest.bundleStamp.buildTs) {
        reasons.push(`served HTML buildTs mismatch: expected ${expectedManifest.bundleStamp.buildTs}, got ${htmlStamp.buildTs}`);
      }
    }
    if (expectedManifest?.files && typeof expectedManifest.files === 'object') {
      for (const [rel, spec] of Object.entries(expectedManifest.files)) {
        if (rel === 'index.html') continue;
        const assetUrl = new URL('/' + rel.replace(/^\/+/, ''), targetUrl).href;
        const aResp = await fetch(assetUrl, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
        if (!aResp.ok) {
          reasons.push(`served asset ${rel} returned HTTP ${aResp.status}`);
          continue;
        }
        const aBuf = Buffer.from(await aResp.arrayBuffer());
        const aSha = sha256Hex(aBuf);
        assetDigests[rel] = aSha;
        if (spec?.sha256 && aSha !== spec.sha256) {
          reasons.push(`served asset ${rel} digest mismatch: expected ${spec.sha256.slice(0, 12)}, got ${aSha.slice(0, 12)}`);
        }
      }
    }
  } catch (err) {
    reasons.push(`HTTP preflight fetch failed: ${err?.message || String(err)}`);
  }

  let ctx = null;
  try {
    ctx = await browserInstance.newContext({ viewport: { width: 800, height: 600 }, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const navResp = await page.goto(targetUrl, { waitUntil: 'load', timeout: 30000 });
    let mainDocBody = null;
    if (navResp) {
      try { mainDocBody = await navResp.body(); } catch { /* ignored */ }
    }
    if (mainDocBody) {
      browserSha256 = sha256Hex(mainDocBody);
    } else {
      reasons.push('browser did not capture main document response bytes');
    }
    const info = await page.evaluate(() => ({
      build: typeof window.__ORBIFLOW_BUILD__ === 'string' ? window.__ORBIFLOW_BUILD__ : null,
      buildTs: typeof window.__ORBIFLOW_BUILD_TS__ === 'string' ? window.__ORBIFLOW_BUILD_TS__ : null,
      swControlled: Boolean(navigator.serviceWorker && navigator.serviceWorker.controller),
    }));
    loadedBuild = info.build;
    loadedBuildTs = info.buildTs;
    swControlled = info.swControlled;
    if (httpSha256 && browserSha256 && browserSha256 !== httpSha256) {
      reasons.push(`browser response digest (${browserSha256.slice(0, 12)}) differs from HTTP digest (${httpSha256.slice(0, 12)})`);
    }
    if (expectedManifest?.indexSha256 && browserSha256 && browserSha256 !== expectedManifest.indexSha256) {
      reasons.push(`browser served digest mismatch: expected ${expectedManifest.indexSha256.slice(0, 12)}, got ${browserSha256.slice(0, 12)}`);
    }
    if (expectedManifest?.bundleStamp?.build && loadedBuild !== expectedManifest.bundleStamp.build) {
      reasons.push(`loaded window.__ORBIFLOW_BUILD__ mismatch: expected ${expectedManifest.bundleStamp.build}, got ${loadedBuild}`);
    }
    if (expectedManifest?.bundleStamp?.buildTs && loadedBuildTs !== expectedManifest.bundleStamp.buildTs) {
      reasons.push(`loaded window.__ORBIFLOW_BUILD_TS__ mismatch: expected ${expectedManifest.bundleStamp.buildTs}, got ${loadedBuildTs}`);
    }
    if (swControlled) {
      reasons.push('service worker unexpectedly controlled check browser context');
    }
  } catch (err) {
    reasons.push(`browser build verification failed: ${err?.message || String(err)}`);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
  }

  return {
    ok: reasons.length === 0,
    workerId,
    servedSha256: browserSha256 || httpSha256,
    httpSha256,
    loadedBuild,
    loadedBuildTs,
    swControlled,
    assetDigests,
    reasons,
    reason: reasons.join('; '),
  };
}

// The check leaves only when what it wrote has gone out. process.exit() straight after the results cut them at the
// pipe's 65,536 bytes when the reader was slow (ssh from a machine with two checks running at once, Fri 4 Dec 2026):
// 522 lines of 663, no line with the count, and the exit code as if all had been read. The promise never settles;
// the process ends in the write's callback, which comes after everything written before it.
const leave = (code) => new Promise(() => { process.exitCode = code; process.stdout.write('', () => process.exit(code)); });

if (listOnly) {
  for (const s of SECTIONS) console.log(s.name);
  await leave(0);
}
if (listJson) {
  console.log(JSON.stringify(SECTIONS.map((s) => ({ id: s.id, name: s.name, weight: s.weight, solo: s.solo }))));
  await leave(0);
}

process.on('unhandledRejection', (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  recordError({ kind: 'unhandled', message: err.message, stack: err.stack || '', section: currentSection, phase: currentSection ? currentPhase : 'global' });
});

if (isWorker) {
  const workerId = opt['worker-id'] || `worker-${process.pid}`;
  let expectedManifest = null;
  if (opt.manifest && fs.existsSync(opt.manifest)) {
    try { expectedManifest = JSON.parse(fs.readFileSync(opt.manifest, 'utf8')); }
    catch (err) {
      process.send({ ready: true, workerId, buildCheck: { ok: false, workerId, reasons: [`failed to read manifest: ${err.message}`], reason: `failed to read manifest: ${err.message}` } });
      process.exit(2);
    }
  }
  setBrowser(await launchBrowser());
  const buildCheck = await verifyServedBuild(browser, base, expectedManifest, workerId);
  process.send({ ready: true, workerId, buildCheck });
  if (!buildCheck.ok) {
    try { await browser.close(); } catch {}
    process.exit(2);
  }
  process.on('message', async (msg) => {
    if (msg && msg.quit) {
      try { await browser.close(); } catch {}
      process.exit(0);
      return;
    }
    if (msg && typeof msg.run === 'number') {
      const idx = msg.run;
      const t0 = Date.now();
      const secName = SECTIONS[idx].name;
      const secId = SECTIONS[idx].id;
      resetSectionState(secName, true);
      let threwErr = null;
      try {
        await SECTIONS[idx].fn();
      } catch (err) {
        threwErr = err;
        const rec = recordError({ kind: 'section.throw', message: err?.message || String(err), stack: err?.stack || '', section: secName, phase: 'run' });
        ok(false, `section "${secName}" threw`, err?.message || String(err), {
          section: secName,
          recordWhat: 'the section threw',
          fingerprint: rec.fingerprint,
          errorFingerprint: rec,
        });
      } finally {
        setCurrentPhase('teardown');
        for (const c of browser.contexts()) await c.close().catch(() => {});
        setCurrentSection(null);
        setCurrentPhase('global');
      }
      const secStatus = threwErr ? 'threw' : failed > 0 ? 'fail' : 'ok';
      process.send({
        done: idx,
        workerId,
        sectionId: secId,
        section: secName,
        status: secStatus,
        servedSha256: buildCheck.servedSha256,
        loadedBuild: buildCheck.loadedBuild,
        loadedBuildTs: buildCheck.loadedBuildTs,
        lines: lineBuf,
        checks: checkRecords,
        count,
        failed,
        unjudged,
        errors: [...errors],
        errorRecords: aggregateErrors(errorRecords),
        globalErrorRecords: aggregateErrors(globalErrorRecords.splice(0)),
        ms: Date.now() - t0,
      });
    }
  });
} else {
  const exactSet = new Set(exactFilters);
  const idSet = new Set(sectionIdFilters);
  const hasFilter = filters.length > 0 || exactSet.size > 0 || idSet.size > 0;
  const selected = [];
  for (let i = 0; i < SECTIONS.length; i++) {
    const s = SECTIONS[i];
    if (!hasFilter
      || filters.some((f) => s.name.includes(f))
      || exactSet.has(s.name)
      || idSet.has(s.id)) {
      selected.push(i);
    }
  }
  const runId = opt['run-id'] || crypto.randomUUID();
  const passNum = Number(opt.pass) || 1;
  const deviceProfile = opt['device-profile'] || 'mixed';
  const startedAt = new Date().toISOString();

  if (selected.length === 0) {
    const why = `No sections matched filter: ${[...filters, ...exactFilters, ...sectionIdFilters].join(', ')}`;
    console.error(why);
    process.exit(2);
  }

  // ---- G2: Prepare & verify served build before starting any check ----
  let tempBuildDir = null;
  let tempManifestFile = null;
  let serveDir = null;
  let servedMode = 'temp-build';
  let expectedManifest = null;
  let manifestPath = opt.manifest ? path.resolve(opt.manifest) : null;
  const preflightInvalidReasons = [];

  const cleanupTemp = () => {
    if (tempManifestFile) { try { fs.rmSync(tempManifestFile, { force: true }); } catch {} tempManifestFile = null; }
    if (tempBuildDir) { try { fs.rmSync(tempBuildDir, { recursive: true, force: true }); } catch {} tempBuildDir = null; }
  };

  if (base) {
    servedMode = 'external-url';
    if (manifestPath) {
      try { expectedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); }
      catch (err) { preflightInvalidReasons.push(`failed to read manifest ${manifestPath}: ${err.message}`); }
    } else {
      // Pin expected response digest & stamp once from the live URL so all workers must agree
      try {
        const resp = await fetch(base, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
        if (!resp.ok) preflightInvalidReasons.push(`HTTP GET ${base} returned ${resp.status}`);
        else {
          const buf = Buffer.from(await resp.arrayBuffer());
          const sha = sha256Hex(buf);
          const stamp = stampOfHtml(buf.toString('utf8'));
          expectedManifest = {
            schema: 'orbiflow-build-manifest/v1',
            createdAt: startedAt,
            sourceRev: null,
            sourceShortRev: stamp.build,
            sourceDirty: null,
            sourceDigest: null,
            bundleStamp: stamp,
            entry: 'index.html',
            indexSha256: sha,
            files: { 'index.html': { bytes: buf.length, sha256: sha } },
          };
        }
      } catch (err) {
        preflightInvalidReasons.push(`failed to fetch ${base}: ${err.message}`);
      }
    }
  } else if (opt['serve-dir'] || opt.prebuilt !== undefined) {
    serveDir = path.resolve(opt['serve-dir'] || (typeof opt.prebuilt === 'string' ? opt.prebuilt : root));
    servedMode = opt['serve-dir'] ? 'serve-dir' : 'prebuilt';
    const candidateManifest = manifestPath || (fs.existsSync(path.join(serveDir, 'manifest.json')) ? path.join(serveDir, 'manifest.json') : null);
    if (candidateManifest) {
      manifestPath = candidateManifest;
      try {
        expectedManifest = JSON.parse(fs.readFileSync(candidateManifest, 'utf8'));
      } catch (err) {
        preflightInvalidReasons.push(`failed to parse manifest ${candidateManifest}: ${err.message}`);
      }
      if (expectedManifest) {
        const checkDisk = verifyManifestFiles(serveDir, expectedManifest);
        if (!checkDisk.ok) preflightInvalidReasons.push(...checkDisk.reasons);
      }
    } else {
      try {
        expectedManifest = manifestFromDir(serveDir);
      } catch (err) {
        preflightInvalidReasons.push(`cannot serve ${serveDir}: ${err.message}`);
      }
    }
  } else {
    servedMode = 'temp-build';
    tempBuildDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-check-'));
    serveDir = tempBuildDir;
    manifestPath = path.join(tempBuildDir, 'manifest.json');
    const buildArgs = [path.join(here, 'build.mjs'), '--out-dir', tempBuildDir, '--manifest', manifestPath, '--quiet'];
    if (noMinify) buildArgs.push('--no-minify');
    if (skipGen) buildArgs.push('--skip-gen');
    try {
      execFileSync(process.execPath, buildArgs, { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      expectedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const checkDisk = verifyManifestFiles(tempBuildDir, expectedManifest);
      if (!checkDisk.ok) preflightInvalidReasons.push(...checkDisk.reasons);
    } catch (err) {
      const detail = (err?.stderr || err?.message || String(err)).trim().split('\n').slice(-4).join(' | ');
      preflightInvalidReasons.push(`isolated temp build failed: ${detail}`);
    }
  }

  const reqJobs = opt.jobs !== undefined ? Number(opt.jobs) : Math.min(12, Math.max(2, os.availableParallelism()));
  const jobs = Math.max(1, Math.min(Number.isFinite(reqJobs) ? reqJobs : 1, selected.length));

  const emitPlan = (servedUrl) => {
    const planObj = {
      schema: PLAN_SCHEMA,
      runId,
      pass: passNum,
      startedAt,
      sourceRev: expectedManifest?.sourceRev ?? null,
      sourceShortRev: expectedManifest?.sourceShortRev ?? expectedManifest?.bundleStamp?.build ?? null,
      sourceDirty: expectedManifest?.sourceDirty ?? null,
      sourceDigest: expectedManifest?.sourceDigest ?? null,
      servedMode,
      servedUrl,
      expectedManifest,
      deviceProfile,
      workers: jobs,
      filters: [...filters, ...exactFilters, ...sectionIdFilters],
      totalListedSections: SECTIONS.length,
      selectedSections: selected.map((idx) => ({ id: SECTIONS[idx].id, name: SECTIONS[idx].name, weight: SECTIONS[idx].weight, solo: SECTIONS[idx].solo })),
      skippedSections: [],
    };
    console.log(`${PLAN_MARKER}${JSON.stringify(planObj)}`);
    return planObj;
  };

  const writeResultJsonIfAsked = (planObj, sectionRecs, runObj) => {
    if (!opt['result-json']) return;
    const outPath = path.resolve(opt['result-json']);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify({ plan: planObj, sections: sectionRecs, run: runObj }, null, 2)}\n`);
  };

  if (preflightInvalidReasons.length > 0) {
    const planObj = emitPlan(base || '');
    const runObj = {
      schema: RUN_SCHEMA,
      runId,
      pass: passNum,
      endedAt: new Date().toISOString(),
      ms: 0,
      exitKind: 'invalid',
      invalidReasons: preflightInvalidReasons,
      sourceRev: expectedManifest?.sourceRev ?? null,
      sourceShortRev: expectedManifest?.sourceShortRev ?? null,
      sourceDirty: expectedManifest?.sourceDirty ?? null,
      sourceDigest: expectedManifest?.sourceDigest ?? null,
      bundleStamp: expectedManifest?.bundleStamp ?? null,
      servedSha256: null,
      workers: { requested: jobs, spawned: 0, completed: 0, crashed: 0, digests: [] },
      sections: { selected: selected.length, completed: 0, missing: selected.map((i) => SECTIONS[i].name), skipped: [] },
      totals: { total: 0, passed: 0, failed: 0, unjudged: 0 },
      footer: '',
      globalErrors: [],
      allErrorFingerprints: [],
    };
    console.log(`${RUN_MARKER}${JSON.stringify(runObj)}`);
    writeResultJsonIfAsked(planObj, [], runObj);
    for (const r of preflightInvalidReasons) console.error(`check.mjs INVALID: ${r}`);
    cleanupTemp();
    await leave(2);
  }

  let server = null;
  if (!base) {
    const srv = await startServer(serveDir, expectedManifest);
    server = srv.server;
    setBase(srv.url);
  }

  if (!manifestPath && expectedManifest) {
    tempManifestFile = path.join(os.tmpdir(), `orbiflow-manifest-${runId}.json`);
    fs.writeFileSync(tempManifestFile, JSON.stringify(expectedManifest));
    manifestPath = tempManifestFile;
  }

  const planObj = emitPlan(base);
  const t0 = Date.now();

  if (jobs <= 1 || selected.length === 1) {
    const finishLoad = startHostLoad();
    setBrowser(await launchBrowser());
    const sectionRecs = [];
    const allSectionErrorRecords = [];
    let totalCount = 0, totalFailed = 0, totalUnjudged = 0;
    let buildCheck = null;
    try {
      buildCheck = await verifyServedBuild(browser, base, expectedManifest, 'main');
      if (!buildCheck.ok) {
        const runObj = {
          schema: RUN_SCHEMA,
          runId,
          pass: passNum,
          endedAt: new Date().toISOString(),
          ms: Date.now() - t0,
          exitKind: 'invalid',
          invalidReasons: buildCheck.reasons,
          sourceRev: expectedManifest?.sourceRev ?? null,
          sourceShortRev: expectedManifest?.sourceShortRev ?? buildCheck.loadedBuild ?? null,
          sourceDirty: expectedManifest?.sourceDirty ?? null,
          sourceDigest: expectedManifest?.sourceDigest ?? null,
          bundleStamp: expectedManifest?.bundleStamp ?? { build: buildCheck.loadedBuild, buildTs: buildCheck.loadedBuildTs },
          servedSha256: buildCheck.servedSha256,
          workers: { requested: 1, spawned: 1, completed: 0, crashed: 0, digests: [buildCheck] },
          sections: { selected: selected.length, completed: 0, missing: selected.map((i) => SECTIONS[i].name), skipped: [] },
          totals: { total: 0, passed: 0, failed: 0, unjudged: 0 },
          footer: '',
          globalErrors: [],
          allErrorFingerprints: [],
        };
        console.log(`${RUN_MARKER}${JSON.stringify(runObj)}`);
        writeResultJsonIfAsked(planObj, [], runObj);
        for (const r of buildCheck.reasons) console.error(`check.mjs INVALID: ${r}`);
        await browser.close();
        if (server) server.close();
        cleanupTemp();
        await leave(2);
      }

      for (const idx of selected) {
        const secName = SECTIONS[idx].name;
        const secId = SECTIONS[idx].id;
        const st0 = Date.now();
        console.log(`# ${secName}`);
        resetSectionState(secName, false);
        let threwErr = null;
        try {
          await SECTIONS[idx].fn();
        } catch (err) {
          threwErr = err;
          const rec = recordError({ kind: 'section.throw', message: err?.message || String(err), stack: err?.stack || '', section: secName, phase: 'run' });
          ok(false, `section "${secName}" threw`, err?.message || String(err), {
            section: secName,
            recordWhat: 'the section threw',
            fingerprint: rec.fingerprint,
            errorFingerprint: rec,
          });
        } finally {
          setCurrentPhase('teardown');
          for (const c of browser.contexts()) await c.close().catch(() => {});
          setCurrentSection(null);
          setCurrentPhase('global');
        }
        const aggSecErrs = aggregateErrors(errorRecords);
        for (const e of aggSecErrs) allSectionErrorRecords.push(e);
        totalCount += count;
        totalFailed += failed;
        totalUnjudged += unjudged;
        const secRec = {
          schema: SECTION_SCHEMA,
          runId,
          sectionId: secId,
          section: secName,
          workerId: 'main',
          servedSha256: buildCheck.servedSha256,
          loadedBuild: buildCheck.loadedBuild,
          loadedBuildTs: buildCheck.loadedBuildTs,
          status: threwErr ? 'threw' : failed > 0 ? 'fail' : 'ok',
          ms: Date.now() - st0,
          count,
          passed: count - failed,
          failed,
          unjudged,
          checks: checkRecords,
          errors: aggSecErrs,
        };
        sectionRecs.push(secRec);
        console.log(`${SECTION_MARKER}${JSON.stringify(secRec)}`);
      }
    } finally {
      await browser.close().catch(() => {});
      if (server) server.close();
      cleanupTemp();
    }

    const globalAgg = aggregateErrors(globalErrorRecords);
    const allAgg = aggregateErrors([...allSectionErrorRecords, ...globalAgg]);
    totalCount++;
    const errOk = allAgg.length === 0;
    if (!errOk) totalFailed++;
    const errSamples = allAgg.slice(0, 3).map((e) => e.sample || e.message).join(' | ');
    const errMore = allAgg.length > 3 ? ` (+${allAgg.length - 3} more)` : '';
    console.log(`${errOk ? 'ok  ' : 'FAIL'} no error was logged${allAgg.length ? '  ' + errSamples + errMore : ''}`);
    const footer = `${totalCount - totalFailed} of ${totalCount} checks passed${totalUnjudged ? `; ${totalUnjudged} not judged on this machine (the lines that begin n/a)` : ''}`;
    console.log(footer);
    const hostLoad = finishLoad();
    console.log(`Check host · ${formatHostLoad(hostLoad)}`);

    const runObj = {
      schema: RUN_SCHEMA,
      hostLoad,
      runId,
      pass: passNum,
      endedAt: new Date().toISOString(),
      ms: Date.now() - t0,
      exitKind: totalFailed ? 'check_fail' : 'ok',
      invalidReasons: [],
      sourceRev: expectedManifest?.sourceRev ?? null,
      sourceShortRev: expectedManifest?.sourceShortRev ?? buildCheck?.loadedBuild ?? null,
      sourceDirty: expectedManifest?.sourceDirty ?? null,
      sourceDigest: expectedManifest?.sourceDigest ?? null,
      bundleStamp: expectedManifest?.bundleStamp ?? { build: buildCheck?.loadedBuild ?? null, buildTs: buildCheck?.loadedBuildTs ?? null },
      servedSha256: buildCheck?.servedSha256 ?? null,
      workers: { requested: 1, spawned: 1, completed: 1, crashed: 0, digests: buildCheck ? [buildCheck] : [] },
      sections: { selected: selected.length, completed: sectionRecs.length, missing: [], skipped: [] },
      totals: { total: totalCount, passed: totalCount - totalFailed, failed: totalFailed, unjudged: totalUnjudged },
      footer,
      globalErrors: globalAgg,
      allErrorFingerprints: allAgg,
    };
    console.log(`${RUN_MARKER}${JSON.stringify(runObj)}`);
    writeResultJsonIfAsked(planObj, sectionRecs, runObj);
    await leave(totalFailed ? 1 : 0);
  }

  const parallelQueue = selected.filter((idx) => !SECTIONS[idx].solo).sort((a, b) => SECTIONS[b].weight - SECTIONS[a].weight);
  const soloQueue = selected.filter((idx) => SECTIONS[idx].solo);
  const workerCount = Math.min(jobs, parallelQueue.length);
  const finishLoad = startHostLoad({ maxJobs: Math.max(1, workerCount) });
  const results = new Array(SECTIONS.length);
  const selfPath = fileURLToPath(import.meta.url);
  const workerDigests = [];
  const runInvalidReasons = [];
  let workersSpawned = 0;
  let workersCompleted = 0;
  let workersCrashed = 0;
  let abortedBeforeChecks = false;

  try {
    if (parallelQueue.length > 0) {
      await new Promise((resolve) => {
        let alive = 0;
        let readyCount = 0;
        let nextPos = 0;
        const children = [];
        const readyChildren = [];
        let dispatched = false;
        let aborted = false;

        const doneCheck = () => { if (alive === 0) resolve(); };
        const abortAll = (reason) => {
          if (reason) runInvalidReasons.push(reason);
          if (aborted) return;
          aborted = true;
          if (!dispatched) abortedBeforeChecks = true;
          for (const ch of children) {
            try { ch.send({ quit: true }); } catch {}
            try { ch.kill('SIGTERM'); } catch {}
          }
        };

        const dispatchTo = (childObj) => {
          if (aborted) return;
          if (nextPos < parallelQueue.length) {
            childObj.currentIdx = parallelQueue[nextPos++];
            childObj.child.send({ run: childObj.currentIdx });
          } else {
            childObj.currentIdx = null;
            childObj.quitting = true;
            childObj.child.send({ quit: true });
          }
        };

        const startDispatchIfAllReady = () => {
          if (aborted || dispatched || readyCount < workerCount) return;
          dispatched = true;
          for (const chObj of readyChildren) dispatchTo(chObj);
        };

        for (let w = 0; w < workerCount; w++) {
          const workerId = `worker-${w + 1}`;
          const workerArgs = ['--worker', '--server-url', base, '--run-id', runId, '--worker-id', workerId];
          if (manifestPath) workerArgs.push('--manifest', manifestPath);
          const child = fork(selfPath, workerArgs, { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
          workersSpawned++;
          alive++;
          const childObj = { child, workerId, currentIdx: null, ready: false, quitting: false };
          children.push(childObj);

          child.on('message', (msg) => {
            if (msg && msg.ready) {
              childObj.ready = true;
              if (msg.buildCheck) workerDigests.push(msg.buildCheck);
              if (!msg.buildCheck?.ok) {
                abortAll(`worker ${workerId} build verification failed: ${msg.buildCheck?.reason || 'unknown'}`);
                return;
              }
              readyCount++;
              readyChildren.push(childObj);
              startDispatchIfAllReady();
              return;
            }
            if (msg && typeof msg.done === 'number') {
              results[msg.done] = msg;
              childObj.currentIdx = null;
              dispatchTo(childObj);
            }
          });

          child.on('exit', (code, signal) => {
            if (!childObj.ready && !aborted) {
              workersCrashed++;
              abortAll(`worker ${workerId} exited before ready (code=${code}, signal=${signal || 'none'})`);
            } else if (childObj.currentIdx !== null && !results[childObj.currentIdx]) {
              workersCrashed++;
              const idx = childObj.currentIdx;
              const reason = `worker ${workerId} exited abnormally during "${SECTIONS[idx].name}" (code=${code}, signal=${signal || 'none'})`;
              runInvalidReasons.push(reason);
              results[idx] = {
                done: idx,
                workerId,
                sectionId: SECTIONS[idx].id,
                section: SECTIONS[idx].name,
                status: 'worker_exited',
                servedSha256: null,
                loadedBuild: null,
                loadedBuildTs: null,
                lines: [`FAIL section "${SECTIONS[idx].name}" worker exited (${code ?? signal})`],
                checks: [{
                  section: SECTIONS[idx].name,
                  sectionId: SECTIONS[idx].id,
                  what: 'the section worker exited',
                  more: reason,
                  status: 'FAIL',
                  nth: 1,
                  key: keyOf(SECTIONS[idx].name, 'the section worker exited'),
                }],
                count: 1,
                failed: 1,
                unjudged: 0,
                errors: [reason],
                errorRecords: aggregateErrors([{ kind: 'worker.exit', message: reason, section: SECTIONS[idx].name, phase: 'run' }]),
                globalErrorRecords: [],
                ms: 0,
              };
              childObj.currentIdx = null;
            } else if (childObj.quitting && code === 0 && !signal) {
              workersCompleted++;
            } else if (!aborted && (code !== 0 || signal)) {
              workersCrashed++;
              runInvalidReasons.push(`worker ${workerId} exited abnormally (code=${code}, signal=${signal || 'none'})`);
            }
            alive--;
            doneCheck();
          });
        }
      });
    }

    if (!abortedBeforeChecks && soloQueue.length > 0) {
      setBrowser(await launchBrowser());
      try {
        const soloBuildCheck = await verifyServedBuild(browser, base, expectedManifest, 'solo-main');
        workerDigests.push(soloBuildCheck);
        if (!soloBuildCheck.ok) {
          runInvalidReasons.push(`solo-main build verification failed: ${soloBuildCheck.reason}`);
          abortedBeforeChecks = true;
        } else {
          for (const idx of soloQueue) {
            const st0 = Date.now();
            const secName = SECTIONS[idx].name;
            const secId = SECTIONS[idx].id;
            resetSectionState(secName, true);
            let threwErr = null;
            try {
              await SECTIONS[idx].fn();
            } catch (err) {
              threwErr = err;
              const rec = recordError({ kind: 'section.throw', message: err?.message || String(err), stack: err?.stack || '', section: secName, phase: 'run' });
              ok(false, `section "${secName}" threw`, err?.message || String(err), {
                section: secName,
                recordWhat: 'the section threw',
                fingerprint: rec.fingerprint,
                errorFingerprint: rec,
              });
            } finally {
              setCurrentPhase('teardown');
              for (const c of browser.contexts()) await c.close().catch(() => {});
              setCurrentSection(null);
              setCurrentPhase('global');
            }
            results[idx] = {
              done: idx,
              workerId: 'solo-main',
              sectionId: secId,
              section: secName,
              status: threwErr ? 'threw' : failed > 0 ? 'fail' : 'ok',
              servedSha256: soloBuildCheck.servedSha256,
              loadedBuild: soloBuildCheck.loadedBuild,
              loadedBuildTs: soloBuildCheck.loadedBuildTs,
              lines: lineBuf,
              checks: checkRecords,
              count,
              failed,
              unjudged,
              errors: [...errors],
              errorRecords: aggregateErrors(errorRecords),
              globalErrorRecords: aggregateErrors(globalErrorRecords.splice(0)),
              ms: Date.now() - st0,
            };
          }
        }
      } finally {
        await browser.close().catch(() => {});
        setBrowser(null);
      }
    }
  } finally {
    if (server) server.close();
    cleanupTemp();
  }

  if (abortedBeforeChecks) {
    const runObj = {
      schema: RUN_SCHEMA,
      runId,
      pass: passNum,
      endedAt: new Date().toISOString(),
      ms: Date.now() - t0,
      exitKind: 'invalid',
      invalidReasons: [...new Set(runInvalidReasons)],
      sourceRev: expectedManifest?.sourceRev ?? null,
      sourceShortRev: expectedManifest?.sourceShortRev ?? null,
      sourceDirty: expectedManifest?.sourceDirty ?? null,
      sourceDigest: expectedManifest?.sourceDigest ?? null,
      bundleStamp: expectedManifest?.bundleStamp ?? null,
      servedSha256: workerDigests.find((d) => d.servedSha256)?.servedSha256 ?? null,
      workers: { requested: jobs, spawned: workersSpawned, completed: workersCompleted, crashed: workersCrashed, digests: workerDigests },
      sections: { selected: selected.length, completed: 0, missing: selected.map((i) => SECTIONS[i].name), skipped: [] },
      totals: { total: 0, passed: 0, failed: 0, unjudged: 0 },
      footer: '',
      globalErrors: [],
      allErrorFingerprints: [],
    };
    console.log(`${RUN_MARKER}${JSON.stringify(runObj)}`);
    writeResultJsonIfAsked(planObj, [], runObj);
    for (const r of runObj.invalidReasons) console.error(`check.mjs INVALID: ${r}`);
    await leave(2);
  }

  const hostLoad = finishLoad();
  let totalCount = 0, totalFailed = 0, totalUnjudged = 0;
  const allSectionErrRecs = [];
  const allGlobalErrRecs = [...globalErrorRecords];
  const sectionRecs = [];
  const missingSections = [];

  for (const idx of selected) {
    const secName = SECTIONS[idx].name;
    const secId = SECTIONS[idx].id;
    const r = results[idx];
    console.log(`# ${secName}`);   // (a section's name before its lines: tools/ratchet.mjs tells checks apart by it)
    if (!r) {
      missingSections.push(secName);
      runInvalidReasons.push(`missing result for section "${secName}"`);
      console.log(`FAIL section "${secName}" missing result`);
      totalCount++;
      totalFailed++;
      const missRec = {
        schema: SECTION_SCHEMA,
        runId,
        sectionId: secId,
        section: secName,
        workerId: null,
        servedSha256: null,
        loadedBuild: null,
        loadedBuildTs: null,
        status: 'missing',
        ms: 0,
        count: 1,
        passed: 0,
        failed: 1,
        unjudged: 0,
        checks: [{ section: secName, sectionId: secId, what: 'the section missing result', more: '', status: 'FAIL', nth: 1, key: keyOf(secName, 'the section missing result') }],
        errors: [],
      };
      sectionRecs.push(missRec);
      console.log(`${SECTION_MARKER}${JSON.stringify(missRec)}`);
      continue;
    }
    for (const line of r.lines) console.log(line);
    totalCount += r.count;
    totalFailed += r.failed;
    totalUnjudged += r.unjudged || 0;
    const secErrs = Array.isArray(r.errorRecords) ? r.errorRecords : aggregateErrors((r.errors || []).map((m) => ({ kind: 'logged', message: m, section: secName, phase: 'run' })));
    for (const e of secErrs) allSectionErrRecs.push(e);
    for (const ge of r.globalErrorRecords || []) allGlobalErrRecs.push(ge);
    const secRec = {
      schema: SECTION_SCHEMA,
      runId,
      sectionId: secId,
      section: secName,
      workerId: r.workerId || null,
      servedSha256: r.servedSha256 || null,
      loadedBuild: r.loadedBuild || null,
      loadedBuildTs: r.loadedBuildTs || null,
      status: r.status || (r.failed > 0 ? 'fail' : 'ok'),
      ms: r.ms || 0,
      count: r.count,
      passed: r.count - r.failed,
      failed: r.failed,
      unjudged: r.unjudged || 0,
      checks: r.checks || [],
      errors: secErrs,
    };
    sectionRecs.push(secRec);
    console.log(`${SECTION_MARKER}${JSON.stringify(secRec)}`);
  }

  const globalAgg = aggregateErrors(allGlobalErrRecs);
  const allAgg = aggregateErrors([...allSectionErrRecs, ...globalAgg]);
  totalCount++;
  const errOk = allAgg.length === 0;
  if (!errOk) totalFailed++;
  const errSamples = allAgg.slice(0, 3).map((e) => e.sample || e.message).join(' | ');
  const errMore = allAgg.length > 3 ? ` (+${allAgg.length - 3} more)` : '';
  console.log(`${errOk ? 'ok  ' : 'FAIL'} no error was logged${allAgg.length ? '  ' + errSamples + errMore : ''}`);
  const footer = `${totalCount - totalFailed} of ${totalCount} checks passed${totalUnjudged ? `; ${totalUnjudged} not judged on this machine (the lines that begin n/a)` : ''} (${((Date.now() - t0) / 1000).toFixed(1)}s, ${jobs} workers)`;
  console.log(footer);
  console.log(`Check host · ${formatHostLoad(hostLoad)}`);

  const isInvalid = runInvalidReasons.length > 0 || workersCrashed > 0 || missingSections.length > 0;
  const runObj = {
    schema: RUN_SCHEMA,
    hostLoad,
    runId,
    pass: passNum,
    endedAt: new Date().toISOString(),
    ms: Date.now() - t0,
    exitKind: isInvalid ? 'invalid' : totalFailed ? 'check_fail' : 'ok',
    invalidReasons: [...new Set(runInvalidReasons)],
    sourceRev: expectedManifest?.sourceRev ?? null,
    sourceShortRev: expectedManifest?.sourceShortRev ?? workerDigests[0]?.loadedBuild ?? null,
    sourceDirty: expectedManifest?.sourceDirty ?? null,
    sourceDigest: expectedManifest?.sourceDigest ?? null,
    bundleStamp: expectedManifest?.bundleStamp ?? { build: workerDigests[0]?.loadedBuild ?? null, buildTs: workerDigests[0]?.loadedBuildTs ?? null },
    servedSha256: workerDigests.find((d) => d.ok && d.servedSha256)?.servedSha256 ?? expectedManifest?.indexSha256 ?? null,
    workers: { requested: jobs, spawned: workersSpawned, completed: workersCompleted, crashed: workersCrashed, digests: workerDigests },
    sections: { selected: selected.length, completed: selected.length - missingSections.length, missing: missingSections, skipped: [] },
    totals: { total: totalCount, passed: totalCount - totalFailed, failed: totalFailed, unjudged: totalUnjudged },
    footer,
    globalErrors: globalAgg,
    allErrorFingerprints: allAgg,
  };
  console.log(`${RUN_MARKER}${JSON.stringify(runObj)}`);
  writeResultJsonIfAsked(planObj, sectionRecs, runObj);

  if (showTiming) {
    const timed = selected
      .map((idx) => ({ idx, name: SECTIONS[idx].name, weight: SECTIONS[idx].weight, ms: results[idx]?.ms ?? 0 }))
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 15);
    console.log('\nTop 15 slowest sections:');
    for (const t of timed) console.log(`  ${(t.ms / 1000).toFixed(2).padStart(6)}s  (w=${String(t.weight).padStart(2)})  ${t.name}`);
  }
  await leave(isInvalid ? 2 : totalFailed ? 1 : 0);
}
