#!/usr/bin/env node
// swipe-corpus.mjs — Benchmark & regression gate for Play across slowest orbifolds
// and swipe trajectories from the live telemetry corpus (desktop mouse + mobile touch).
//
// Usage:
//   node tools/perf/swipe-corpus.mjs
//   node tools/perf/swipe-corpus.mjs --live --url https://spacesheep.dev/@yaroslavvb/orbiflow

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../lib/playwright.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const defaultBundle = path.join(repoRoot, 'docs', 'index.html');
const DEFAULT_CORPUS_URL = 'https://fn-telemetry.mathornament.workers.dev/api/swipes/corpus';

const SLOWEST_PLAY_ORBFOLDS = ['237', '2,3,13', '333x', '238', '*3333', '24i', 'o'];
const STRICT_ZERO_POP_SIGS = new Set(['3333', '2223', '4*2', '*432', '442', '*∞∞∞', '∞∞∞']);
const DEFAULT_SWIPE_HOTSPOTS = [
  { sig: '*∞∞∞', print: 'jets', chart: 'disc' },
  { sig: '3333', print: 'jets', chart: 'disc' },
  { sig: '2223', print: 'jets', chart: 'klein' },
  { sig: '4*2', print: 'jets', chart: 'plane' },
  { sig: '*432', print: 'jets', chart: 'globe' },
  { sig: '442', print: 'jets', chart: 'plane' },
  { sig: '∞∞∞', print: 'jets', chart: 'disc' },
  { sig: '24∞', print: 'jets', chart: 'disc' },
  { sig: '22∞', print: 'jets', chart: 'ring' },
  { sig: '∞∞f', print: 'jets', chart: 'disc' },
];

const DEFAULT_TRAJECTORIES = [
  { name: 'vert-flick-up', x0: 0.50, y0: 0.74, x1: 0.52, y1: 0.28, dtMs: 80, flick: true },
  { name: 'diag-flick', x0: 0.30, y0: 0.70, x1: 0.68, y1: 0.32, dtMs: 85, flick: true },
  { name: 'horiz-flick', x0: 0.22, y0: 0.52, x1: 0.76, y1: 0.50, dtMs: 90, flick: true },
  { name: 'sustained-drag', x0: 0.35, y0: 0.62, x1: 0.62, y1: 0.36, dtMs: 220, flick: false },
];

function parseArgs(argv) {
  const out = {
    url: '',
    live: false,
    corpusUrl: DEFAULT_CORPUS_URL,
    outFile: '',
    headed: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') out.url = argv[++i] || '';
    else if (a === '--live') out.live = true;
    else if (a === '--corpus-url') out.corpusUrl = argv[++i] || DEFAULT_CORPUS_URL;
    else if (a === '--out') out.outFile = argv[++i] || '';
    else if (a === '--headed') out.headed = true;
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node swipe-corpus.mjs [--url PAGE_URL] [--live] [--corpus-url API] [--out FILE] [--headed]');
      process.exit(0);
    }
  }
  return out;
}

async function startLocalServer(htmlFile) {
  const html = fs.readFileSync(htmlFile, 'utf8');
  const server = http.createServer((req, res) => {
    const u = (req.url || '/').split('?')[0];
    if (u === '/' || u === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, url: `http://127.0.0.1:${port}/index.html` };
}

async function fetchLiveCorpus(corpusUrl) {
  try {
    const res = await fetch(corpusUrl, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function buildHotspotList(liveCorpus) {
  const seen = new Set();
  const out = [];
  const pushCombo = (sig, print, chart, sample = null) => {
    if (!sig || !print) return;
    const key = `${sig}|${print}|${chart || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ sig, print, chart: chart || '', sample });
  };
  if (liveCorpus && Array.isArray(liveCorpus.combos)) {
    for (const c of liveCorpus.combos) {
      pushCombo(c.sig, c.print, c.chart, c.sample || null);
    }
  }
  for (const d of DEFAULT_SWIPE_HOTSPOTS) {
    pushCombo(d.sig, d.print, d.chart, null);
  }
  return out;
}

async function resolveAppFrame(page) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    for (const f of page.frames()) {
      try {
        const ready = await f.evaluate(() => Boolean(window.orbiflow && window.orbiflow.skipLog && document.getElementById('custom-in') && document.querySelector('#c2')));
        if (ready) return f;
      } catch {
        // Ignore cross-frame race during load
      }
    }
    await page.waitForTimeout(120);
  }
  throw new Error('Timed out waiting for window.orbiflow inside page/frame');
}

async function waitFrames(frame, n = 4) {
  await frame.evaluate(
    (count) => new Promise((resolve) => {
      let left = count;
      const tick = () => {
        if (--left <= 0) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }),
    n
  );
}

async function performMouseSwipe(page, box, traj) {
  const x0 = box.x + box.width * traj.x0;
  const y0 = box.y + box.height * traj.y0;
  const x1 = box.x + box.width * traj.x1;
  const y1 = box.y + box.height * traj.y1;
  const steps = Math.max(4, Math.round((traj.dtMs || 90) / 14));
  const stepWait = Math.max(4, Math.round((traj.dtMs || 90) / steps));
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await page.mouse.move(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
    await page.waitForTimeout(stepWait);
  }
  await page.mouse.up();
}

async function performTouchSwipe(page, cdp, box, traj) {
  const x0 = Math.round(box.x + box.width * traj.x0);
  const y0 = Math.round(box.y + box.height * traj.y0);
  const x1 = Math.round(box.x + box.width * traj.x1);
  const y1 = Math.round(box.y + box.height * traj.y1);
  const steps = Math.max(4, Math.round((traj.dtMs || 85) / 14));
  const stepWait = Math.max(4, Math.round((traj.dtMs || 85) / steps));

  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: x0, y: y0, radiusX: 12, radiusY: 12, force: 1, id: 1 }],
  });
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const tx = Math.round(x0 + (x1 - x0) * t);
    const ty = Math.round(y0 + (y1 - y0) * t);
    await page.waitForTimeout(stepWait);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: tx, y: ty, radiusX: 12, radiusY: 12, force: 1, id: 1 }],
    });
  }
  await page.waitForTimeout(8);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
}

async function pickOrbifold(frame, sig) {
  await frame.evaluate((s) => {
    window.orbiflow.goOn(false);
    if (window.orbiflow.state().dec) window.orbiflow.setDecompose(false);
    const inp = document.getElementById('custom-in');
    if (inp) {
      inp.value = s;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.blur();
    }
  }, sig);
  await waitFrames(frame, 6);
  const st = await frame.evaluate(() => window.orbiflow.state());
  assert.ok(st && st.sig, `Expected valid orbifold after picking ${sig}`);
  assert.equal(st.dec, false, `Expected decompose=false on ${sig}`);
}

async function setupView(frame, { sig, print, chart }) {
  if (sig) await pickOrbifold(frame, sig);
  await frame.evaluate(({ p, c }) => {
    window.orbiflow.goOn(false);
    if (p) window.orbiflow.setPrint(p);
    if (c) window.orbiflow.setChart(c);
  }, { p: print, c: chart });
  await waitFrames(frame, 8);
  await frame.evaluate(() => {
    window.orbiflow.sync.reset();
    window.orbiflow.fidelity.reset();
    window.orbiflow.skipLog.flush('manual');
  });
  await waitFrames(frame, 2);
}

async function run() {
  const opts = parseArgs(process.argv.slice(2));
  let serverObj = null;
  let targetUrl = opts.url;
  if (!targetUrl) {
    if (!fs.existsSync(defaultBundle)) {
      throw new Error(`Missing built bundle at ${defaultBundle}; run npm run build first`);
    }
    serverObj = await startLocalServer(defaultBundle);
    targetUrl = serverObj.url;
  }

  let liveCorpus = null;
  if (opts.live) {
    liveCorpus = await fetchLiveCorpus(opts.corpusUrl);
  }
  const hotspots = buildHotspotList(liveCorpus);
  const sampleTraj = (liveCorpus && Array.isArray(liveCorpus.archetypes) && liveCorpus.archetypes.length)
    ? liveCorpus.archetypes
        .filter((a) => a && a.dist >= 0.1)
        .slice(0, 3)
        .map((a, idx) => ({
          name: `live-${a.ptr}-${a.dir}-${idx}`,
          x0: a.x0 ?? 0.5,
          y0: a.y0 ?? 0.72,
          x1: a.x1 ?? 0.5,
          y1: a.y1 ?? 0.30,
          dtMs: Math.max(45, Math.min(240, a.dtMs || 85)),
          flick: !!a.flick,
        }))
    : [];
  const trajectories = sampleTraj.length ? sampleTraj : DEFAULT_TRAJECTORIES;

  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    executablePath: resolveChromeBin(),
    headless: !opts.headed,
    args: ['--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const report = {
    url: targetUrl,
    liveCorpusLoaded: !!liveCorpus,
    liveCorpusSwipes: liveCorpus?.summary?.totalSwipes ?? 0,
    play: [],
    desktopSwipes: [],
    mobileSwipes: [],
    consoleErrors: [],
    pageErrors: [],
  };

  try {
    // 1. Desktop (1280x800): Play cold-start + desktop swipe hotspots
    const deskCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const deskPage = await deskCtx.newPage();
    deskPage.on('console', (msg) => {
      if (msg.type() === 'error') report.consoleErrors.push(`[desktop] ${msg.text()}`);
    });
    deskPage.on('pageerror', (err) => report.pageErrors.push(`[desktop] ${err.message}`));
    await deskPage.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    const deskFrame = await resolveAppFrame(deskPage);
    await waitFrames(deskFrame, 8);

    // Disable autoplay/beacon side effects to external collectors during corpus sweep
    await deskFrame.evaluate(() => {
      if (window.orbiflow?.skipLog?.setEndpoint) window.orbiflow.skipLog.setEndpoint('off');
    });

    for (const sig of SLOWEST_PLAY_ORBFOLDS) {
      await pickOrbifold(deskFrame, sig);
      await deskFrame.evaluate(() => {
        window.orbiflow.setPrint('jets');
        window.orbiflow.fidelity.reset();
      });
      await waitFrames(deskFrame, 4);
      const res = await deskFrame.evaluate(() => {
        const t0 = performance.now();
        const line = window.orbiflow.goLine();
        const goLineMs = performance.now() - t0;
        const p0 = performance.now();
        window.orbiflow.goOn(true);
        const goOnMs = performance.now() - p0;
        const playState = window.orbiflow.play();
        return { goLineMs, goOnMs, hasLine: !!line, kind: playState?.kind || '' };
      });
      await waitFrames(deskFrame, 12);
      const afterTrip = await deskFrame.evaluate(() => {
        const trip = window.orbiflow.trip();
        window.orbiflow.goOn(false);
        return { trip, pops: window.orbiflow.fidelity.get()?.pops || 0 };
      });
      assert.ok(res.hasLine, `Play goLine() returned null for ${sig}`);
      assert.ok(res.goLineMs < 5, `Play cold-start >= 5 ms for ${sig}: ${res.goLineMs.toFixed(2)} ms`);
      assert.equal(afterTrip.pops, 0, `Play caused pop on ${sig}`);
      report.play.push({ sig, ...res, ...afterTrip });
    }

    const deskBox = await deskFrame.locator('#c2').boundingBox();
    assert.ok(deskBox && deskBox.width > 100, 'Desktop canvas #c2 boundingBox missing');
    for (let i = 0; i < hotspots.length; i++) {
      const combo = hotspots[i];
      const traj = trajectories[i % trajectories.length];
      await setupView(deskFrame, combo);
      await performMouseSwipe(deskPage, deskBox, traj);
      await waitFrames(deskFrame, 18);
      const flushed = await deskFrame.evaluate(() => ({
        ep: window.orbiflow.skipLog.flush('manual'),
        swipesRing: window.orbiflow.skipLog.swipes(),
        fid: window.orbiflow.fidelity.get(),
      }));
      const swipes = flushed.ep?.swipes || [];
      assert.ok(swipes.length > 0, `No swipe recorded on desktop for ${combo.sig}|${combo.print}|${combo.chart}`);
      const popEvs = flushed.fid?.events || [];
      const badPops = popEvs.filter((e) => e && (e.abrupt || e.kind === 'tier-change' || e.kind === 'zoom-blur-pop' || e.kind === 'zoom-sharpen-pop'));
      assert.equal(badPops.length, 0, `Abrupt/quality pop during desktop swipe on ${combo.sig}: ${JSON.stringify(badPops)}`);
      const normSig = String(combo.sig || '').replace(/\u2217/g, '*');
      if (STRICT_ZERO_POP_SIGS.has(normSig)) {
        assert.equal(flushed.fid?.pops || 0, 0, `Pop detected during desktop swipe on ${combo.sig}`);
      }
      report.desktopSwipes.push({
        combo: `${combo.sig}|${combo.print}|${combo.chart}`,
        traj: traj.name,
        swipes: swipes.length,
        skips: flushed.ep?.skips || 0,
        pops: flushed.fid?.pops || 0,
        maxPopScore: flushed.fid?.maxScore || 0,
        firstSwipe: swipes[0],
      });
    }
    await deskCtx.close();

    // 2. Mobile (390x844, touch): fast touch flick hotspots, a step in every picture
    const mobCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 3,
    });
    const mobPage = await mobCtx.newPage();
    mobPage.on('console', (msg) => {
      if (msg.type() === 'error') report.consoleErrors.push(`[mobile] ${msg.text()}`);
    });
    mobPage.on('pageerror', (err) => report.pageErrors.push(`[mobile] ${err.message}`));
    await mobPage.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    const mobFrame = await resolveAppFrame(mobPage);
    await waitFrames(mobFrame, 8);
    await mobFrame.evaluate(() => {
      if (window.orbiflow?.skipLog?.setEndpoint) window.orbiflow.skipLog.setEndpoint('off');
    });
    const mobCdp = await mobCtx.newCDPSession(mobPage);
    const mobBox = await mobFrame.locator('#c2').boundingBox();
    assert.ok(mobBox && mobBox.width > 100, 'Mobile canvas #c2 boundingBox missing');

    const fastFlick = { name: 'mobile-fast-vert-flick', x0: 0.50, y0: 0.78, x1: 0.52, y1: 0.22, dtMs: 75, flick: true };
    const horizFlick = { name: 'mobile-fast-horiz-flick', x0: 0.20, y0: 0.28, x1: 0.80, y1: 0.30, dtMs: 75, flick: true };
    const mobileCombos = hotspots.slice(0, 5);
    for (const combo of mobileCombos) {
      await setupView(mobFrame, combo);
      const flick = (combo.chart === 'ring' || combo.chart === 'strip') ? horizFlick : fastFlick;
      await performTouchSwipe(mobPage, mobCdp, mobBox, flick);
      await waitFrames(mobFrame, 16);
      const flushed = await mobFrame.evaluate(() => ({
        ep: window.orbiflow.skipLog.flush('manual'),
        fid: window.orbiflow.fidelity.get(),
        fluidStats: typeof window.orbiflow.fluid === 'function' ? window.orbiflow.fluid() : null,
      }));
      const swipes = flushed.ep?.swipes || [];
      assert.ok(swipes.length > 0, `No swipe recorded on mobile for ${combo.sig}|${combo.print}|${combo.chart}`);
      const popEvs = flushed.fid?.events || [];
      const badPops = popEvs.filter((e) => e && (e.abrupt || e.kind === 'tier-change' || e.kind === 'zoom-blur-pop' || e.kind === 'zoom-sharpen-pop'));
      assert.equal(badPops.length, 0, `Abrupt/quality pop during mobile swipe on ${combo.sig}: ${JSON.stringify(badPops)}`);
      const normSig = String(combo.sig || '').replace(/\u2217/g, '*');
      if (STRICT_ZERO_POP_SIGS.has(normSig)) {
        assert.equal(flushed.fid?.pops || 0, 0, `Pop detected during mobile swipe on ${combo.sig}`);
      }
      // (a phone puts off steps of a swipe at level 2 alone since Thu 31 Dec 2026: plan-fluid-step.js, motionGatesNext)
      const sawSurrogate = swipes.some((s) => s.surrogate === true);
      if (combo.print === 'jets' && combo.chart !== 'globe' && combo.chart !== 'peirce' && (flushed.ep?.tierMax ?? 0) < 2) {
        assert.ok(!sawSurrogate, `Expected a step in every picture of a mobile fast swipe for ${combo.sig}|${combo.chart}`);
      }
      report.mobileSwipes.push({
        combo: `${combo.sig}|${combo.print}|${combo.chart}`,
        swipes: swipes.length,
        skips: flushed.ep?.skips || 0,
        pops: flushed.fid?.pops || 0,
        maxPopScore: flushed.fid?.maxScore || 0,
        surrogate: sawSurrogate,
        firstSwipe: swipes[0],
      });
    }
    await mobCtx.close();

    assert.deepEqual(report.consoleErrors, [], `Console errors: ${report.consoleErrors.join('; ')}`);
    assert.deepEqual(report.pageErrors, [], `Page errors: ${report.pageErrors.join('; ')}`);

    if (opts.outFile) {
      fs.writeFileSync(opts.outFile, JSON.stringify(report, null, 2));
    }
    const maxPlayMs = Math.max(...report.play.map((p) => p.goLineMs));
    const totalPops = report.desktopSwipes.reduce((a, x) => a + x.pops, 0) + report.mobileSwipes.reduce((a, x) => a + x.pops, 0);
    const totalSkips = report.desktopSwipes.reduce((a, x) => a + x.skips, 0) + report.mobileSwipes.reduce((a, x) => a + x.skips, 0);
    console.log(
      `PASS swipe-corpus: Play=${report.play.length} orbifolds (max goLine=${maxPlayMs.toFixed(2)} ms < 5 ms), ` +
      `desktopSwipes=${report.desktopSwipes.length}, mobileSwipes=${report.mobileSwipes.length}, ` +
      `totalPops=${totalPops} (abrupt/tier=0), totalSkips=${totalSkips}, errors=0`
    );
  } finally {
    await browser.close();
    if (serverObj) serverObj.server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
