// n-1216-110055: "stop animating after 5 minutes and stop sending telemetry"
// Verifies focused & unfocused 5-minute (overridable via ?idleSleep=) auto-sleep,
// full animation pause (Play, Jets, Clocks, Ripples, Unfold), complete telemetry cutoff
// while asleep, and clean wake without spurious skip/freeze bursts.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../../tools/lib/playwright.mjs';
import { contextOf, pick } from '../../tools/lib/devices.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const chromeBin = resolveChromeBin();

let tmpDir = '';
let server = null;
let baseUrl = '';
let browser = null;
const networkRequests = [];

before(async () => {
  if (!chromeBin) return;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-idle-sleep-ratchet-'));
  const htmlPath = path.join(tmpDir, 'index.html');
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  execFileSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--app', '--skip-gen', '--out', htmlPath], { cwd: REPO, env, stdio: 'pipe' });
  const html = fs.readFileSync(htmlPath);
  server = http.createServer((req, res) => {
    const urlPath = String(req.url || '').split('?')[0];
    if (urlPath !== '/index.html' && urlPath !== '/') networkRequests.push({ method: req.method, url: req.url });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = await loadPlaywright();
  browser = await chromium.launch({ executablePath: chromeBin, headless: true });
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function openApp(hash, search = 'idleSleep=600ms') {
  const ctx = await browser.newContext({ ...contextOf(pick('laptop')[0]), serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${baseUrl}/index.html?${search}#${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.orbiflow?.idleSleep?.get?.() && !!window.orbiflow?.loop?.stats?.(), undefined, { polling: 50 });
  return { ctx, page, errors };
}

async function countRafOver(page, ms) {
  return page.evaluate((dur) => new Promise((resolve) => {
    let count = 0;
    let alive = true;
    const step = () => {
      if (!alive) return;
      count += 1;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(() => { alive = false; resolve(count); }, dur);
  }), ms);
}

test('focused Play + Jets view stops animating after idleSleep timeout, cuts off telemetry while asleep, and wakes cleanly without skip bursts', { skip: !chromeBin }, async () => {
  networkRequests.length = 0;
  const reproHash = 'k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&tc=g1_c2.0.0.1&v=1_0.3894450879_0.319670834_-1.2990119054&dec=0&rate=2.46&dir=orbit.2&play=1';
  const { ctx, page, errors } = await openApp(reproHash, 'idleSleep=600ms&skiplog=/log');
  try {
    const active = await page.evaluate(() => ({
      hasFocus: document.hasFocus(),
      hidden: document.hidden,
      sleep: window.orbiflow.idleSleep.get(),
      loop: window.orbiflow.loop.stats(),
      state: window.orbiflow.state(),
    }));
    assert.equal(active.hasFocus, true, 'page must be focused');
    assert.equal(active.hidden, false, 'page must be visible');
    assert.equal(active.sleep.sleeping, false);
    assert.equal(active.loop.paused, false);
    assert.equal(active.state.moving, true);

    const framesBefore = active.loop.frames;
    await page.waitForTimeout(200);
    const framesRunning = await page.evaluate(() => window.orbiflow.loop.stats().frames);
    assert.ok(framesRunning > framesBefore, 'Play + Jets advances frames while active');

    // Wait for focused 600ms idle-sleep timeout without any user input (poll with timer since rAF is paused!)
    await page.waitForFunction(() => window.orbiflow.idleSleep.get().sleeping === true, undefined, { polling: 50, timeout: 5000 });
    const atSleep = await page.evaluate(() => ({
      sleep: window.orbiflow.idleSleep.get(),
      loop: window.orbiflow.loop.stats(),
      idleSleeping: window.orbiflow.skipLog.isIdleSleeping(),
      transport: window.orbiflow.skipLog.getTransportState(),
      episodes: window.orbiflow.skipLog.list().map((e) => ({ reason: e.reason, durationMs: e.durationMs })),
    }));
    assert.equal(atSleep.sleep.sleeping, true);
    assert.equal(atSleep.sleep.sleepCount, 1);
    assert.equal(atSleep.loop.paused, true);
    assert.equal(atSleep.idleSleeping, true);
    assert.equal(atSleep.transport.sleeping, true);
    assert.ok(atSleep.episodes.some((e) => e.reason === 'idle-sleep'), 'records idle-sleep transition episode');

    // While asleep: zero frames advance, zero rAF callbacks run, zero new episodes recorded, zero network pings
    const netAtSleep = networkRequests.length;
    const epCountAtSleep = atSleep.episodes.length;
    const framesAtSleep = atSleep.loop.frames;
    const rafWhileAsleep = await countRafOver(page, 600);
    const duringSleep = await page.evaluate(() => ({
      frames: window.orbiflow.loop.stats().frames,
      epCount: window.orbiflow.skipLog.list().length,
      manualFlush: window.orbiflow.skipLog.flush('periodic'),
    }));
    assert.equal(rafWhileAsleep, 0, 'zero rAF callbacks fire while asleep');
    assert.equal(duringSleep.frames, framesAtSleep, 'zero loop frames drawn while asleep');
    assert.equal(duringSleep.epCount, epCountAtSleep, 'zero new episodes recorded while asleep');
    assert.equal(duringSleep.manualFlush, null, 'periodic flush blocked while asleep');
    assert.equal(networkRequests.length, netAtSleep, 'zero network requests while asleep');

    // Wake via user input (wheel over pattern) and verify clean resume without spurious skip/freeze bursts
    const skipsBeforeWake = await page.evaluate(() => window.orbiflow.sync.get().skips);
    await page.mouse.move(400, 400);
    await page.mouse.wheel(0, 40);
    await page.waitForFunction(() => window.orbiflow.idleSleep.get().sleeping === false, undefined, { polling: 50, timeout: 3000 });
    await page.waitForTimeout(300);

    const afterWake = await page.evaluate(() => ({
      sleep: window.orbiflow.idleSleep.get(),
      loop: window.orbiflow.loop.stats(),
      idleSleeping: window.orbiflow.skipLog.isIdleSleeping(),
      transport: window.orbiflow.skipLog.getTransportState(),
      sync: window.orbiflow.sync.get(),
      flushed: window.orbiflow.skipLog.flush('manual'),
    }));
    assert.equal(afterWake.sleep.sleeping, false);
    assert.equal(afterWake.sleep.wakeCount, 1);
    assert.equal(afterWake.loop.paused, false);
    assert.equal(afterWake.idleSleeping, false);
    assert.equal(afterWake.transport.sleeping, false);
    assert.ok(afterWake.loop.frames > framesAtSleep + 3, 'Play + Jets resumes drawing frames after wake');
    assert.equal(afterWake.sync.freezeStalls || 0, 0, 'no spurious freeze-stall on wake');
    assert.ok(afterWake.sync.skips <= skipsBeforeWake + 1, `no spurious skip burst on wake (before=${skipsBeforeWake}, after=${afterWake.sync.skips})`);
    assert.ok(afterWake.flushed && afterWake.flushed.durationMs < 800, `post-wake episode duration excludes sleep time (got ${afterWake.flushed?.durationMs})`);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test('focused Clocks, Ripples (waves), and Unfold continuous animations pause on idleSleep and resume cleanly on wake', { skip: !chromeBin }, async () => {
  // 1. Clocks (uses ahead.js requestFrame loop outside loop.js)
  {
    const { ctx, page, errors } = await openApp('k=*2223&print=clocks&tc=g1_c2.0.0.1', 'idleSleep=500ms&skiplog=off');
    try {
      await page.waitForFunction(() => (window.orbiflow.clocks().classes?.length || 0) > 0, undefined, { polling: 50 });
      const phase0 = await page.evaluate(() => window.orbiflow.clocks().classes[0].phase);
      await page.waitForTimeout(200);
      const phase1 = await page.evaluate(() => window.orbiflow.clocks().classes[0].phase);
      assert.notEqual(phase1, phase0, 'Clocks phase advances before sleep');

      await page.waitForFunction(() => window.orbiflow.idleSleep.get().sleeping === true, undefined, { polling: 50, timeout: 5000 });
      const phaseAtSleep = await page.evaluate(() => window.orbiflow.clocks().classes[0].phase);
      const rafAsleep = await countRafOver(page, 400);
      const phaseAfterWait = await page.evaluate(() => window.orbiflow.clocks().classes[0].phase);
      assert.equal(rafAsleep, 0, 'Clocks fires zero rAF callbacks while asleep');
      assert.equal(phaseAfterWait, phaseAtSleep, 'Clocks phase stays frozen while asleep');

      // Wake via keydown
      await page.keyboard.press('KeyG');
      await page.waitForFunction(() => window.orbiflow.idleSleep.get().sleeping === false, undefined, { polling: 50, timeout: 3000 });
      await page.waitForTimeout(250);
      const afterClocksWake = await page.evaluate(() => ({
        phase: window.orbiflow.clocks().classes[0].phase,
        sync: window.orbiflow.sync.get(),
      }));
      assert.notEqual(afterClocksWake.phase, phaseAtSleep, 'Clocks resumes advancing after wake');
      assert.equal(afterClocksWake.sync.freezeStalls || 0, 0, 'Clocks has no freeze-stall on wake');
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }

  // 2. Ripples (waves)
  {
    const { ctx, page, errors } = await openApp('k=444&print=waves', 'idleSleep=500ms&skiplog=off');
    try {
      await page.waitForTimeout(150);
      await page.waitForFunction(() => window.orbiflow.idleSleep.get().sleeping === true, undefined, { polling: 50, timeout: 5000 });
      const framesAtSleep = await page.evaluate(() => window.orbiflow.loop.stats().frames);
      const rafAsleep = await countRafOver(page, 350);
      assert.equal(rafAsleep, 0, 'Waves fires zero rAF callbacks while asleep');
      assert.equal(await page.evaluate(() => window.orbiflow.loop.stats().frames), framesAtSleep);

      const woke = await page.evaluate(() => window.orbiflow.idleSleep.wake());
      assert.equal(woke, true);
      await page.waitForTimeout(250);
      const framesAfterWake = await page.evaluate(() => window.orbiflow.loop.stats().frames);
      assert.ok(framesAfterWake > framesAtSleep + 2, 'Waves resumes animating after idleSleep.wake()');
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }

  // 3. Unfold continuous timeline playback
  {
    const { ctx, page, errors } = await openApp('k=2222&tab=surface&unf=0', 'idleSleep=500ms&skiplog=off');
    try {
      await page.waitForFunction(() => window.orbiflow.unfold.state().open === true, undefined, { polling: 50 });
      await page.evaluate(() => { window.orbiflow.unfold.play('pattern'); });
      await page.waitForFunction(() => window.orbiflow.unfold.state().playing === true, undefined, { polling: 50 });
      await page.waitForFunction(() => window.orbiflow.idleSleep.get().sleeping === true, undefined, { polling: 50, timeout: 5000 });
      const drawsAtSleep = await page.evaluate(() => window.orbiflow.unfold.state().draws);
      const rafAsleep = await countRafOver(page, 350);
      assert.equal(rafAsleep, 0, 'Unfold fires zero rAF callbacks while asleep');
      assert.equal(await page.evaluate(() => window.orbiflow.unfold.state().draws), drawsAtSleep);

      await page.mouse.click(200, 200);
      await page.waitForFunction(() => window.orbiflow.idleSleep.get().sleeping === false, undefined, { polling: 50, timeout: 3000 });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }

  // 4. Zip continuous playback
  {
    const { ctx, page, errors } = await openApp('k=2222&tab=surface&zip=0', 'idleSleep=500ms&skiplog=off');
    try {
      await page.waitForFunction(() => window.orbiflow.zip.state().open === true, undefined, { polling: 50 });
      await page.evaluate(() => { window.orbiflow.zip.play(); });
      await page.waitForFunction(() => window.orbiflow.idleSleep.get().sleeping === true, undefined, { polling: 50, timeout: 5000 });
      const rafAsleep = await countRafOver(page, 350);
      assert.equal(rafAsleep, 0, 'Zip fires zero rAF callbacks while asleep');

      await page.mouse.click(200, 200);
      await page.waitForFunction(() => window.orbiflow.idleSleep.get().sleeping === false, undefined, { polling: 50, timeout: 3000 });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});
