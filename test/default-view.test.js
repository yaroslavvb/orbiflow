// Direct ask (Tue 15 Dec 2026): make #k=*642&p=k0-k1-k2&c=&print=jets&tc=c2.0.0.1_t2.0.0.1 the default landing view.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../tools/lib/playwright.mjs';
import { contextOf, pick } from '../tools/lib/devices.mjs';
import { pageSrc } from './support/page-src.js';
import { HOME_PRINT } from '../src/print-kinds.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_ADDRESS = 'k=*642&p=k0-k1-k2&c=&print=jets&tc=c2.0.0.1_t2.0.0.1';

test('the page opens in the Jets, and src/page.js sets HOME_HASH without print= so printExplicit stays false', () => {
  const src = pageSrc();
  assert.equal(HOME_PRINT, 'jets');
  assert.match(src, /const HOME_HASH = 'k=\*642&p=k0-k1-k2&c=&tc=c2\.0\.0\.1_t2\.0\.0\.1';/);
  const m = src.match(/const HOME_HASH = '([^']*)';/);
  assert.ok(m && !/(^|&)print=/.test(m[1]), 'HOME_HASH omits print= so default boot leaves printExplicit false');
});

let tmpDir = '';
let server = null;
let baseUrl = '';
let browser = null;
const chromeBin = resolveChromeBin();

async function openUrl(page, hash = '') {
  await page.goto('about:blank');
  const url = hash ? `${baseUrl}/#${hash}` : `${baseUrl}/`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const s = window.orbiflow?.state?.(), fl = window.orbiflow?.fluid?.();
    return !!s && s.sig && !s.moving && !!fl && fl.ready && fl.active;
  }, null, { timeout: 20_000 });
}

async function typeSig(page, text, wantSig) {
  await page.fill('#custom-in', text);
  await page.press('#custom-in', 'Enter');
  await page.waitForFunction(
    (sig) => window.orbiflow?.state?.().sig === sig && !window.orbiflow.state().moving,
    wantSig,
    { timeout: 15_000 },
  );
}

before(async () => {
  if (!chromeBin) return;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-default-view-'));
  const htmlPath = path.join(tmpDir, 'index.html');
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  execFileSync(
    process.execPath,
    [path.join(REPO, 'tools', 'build.mjs'), '--app', '--skip-gen', '--out', htmlPath],
    { cwd: REPO, env, stdio: 'pipe' },
  );
  const html = fs.readFileSync(htmlPath);
  server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/index.html`;
  const { chromium } = await loadPlaywright();
  browser = await chromium.launch({ executablePath: chromeBin, headless: true });
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('bare landing opens *642 Jets with tc=c2.0.0.1_t2.0.0.1 across laptop, ipad-chrome, and pixel-10', { skip: !chromeBin }, async () => {
  const cases = [
    ['laptop', 'dark'],
    ['ipad-chrome', 'dark'],
    ['ipad-chrome', 'light'],
    ['pixel-10', 'dark'],
  ];
  for (const [devId, scheme] of cases) {
    const dev = pick(devId)[0];
    const hashParam = scheme === 'light' ? 'theme=light' : '';
    const ctx = await browser.newContext({ ...contextOf(dev, { colorScheme: scheme }), serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openUrl(page, hashParam);
      await page.evaluate(() => window.orbiflow.jetsStep(120));
      const snap = await page.evaluate(() => {
        const s = window.orbiflow.state();
        const d = window.orbiflow.shot().data;
        let samples = 0, colored = 0;
        for (let i = 0; i < d.length; i += 4 * 7) {
          samples++;
          if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 18) colored++;
        }
        return {
          sig: s.sig,
          tc: window.orbiflow.tc().text,
          print: s.print,
          address: s.address,
          dec: s.dec,
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          inkPct: (100 * colored) / Math.max(1, samples),
        };
      });
      assert.equal(snap.sig, '*642', `${devId} (${scheme}) lands on *642`);
      assert.equal(snap.print, 'jets', `${devId} (${scheme}) lands on jets`);
      assert.equal(snap.address, DEFAULT_ADDRESS + (hashParam && `&${hashParam}`), `${devId} (${scheme}) has canonical address`);   // (and the theme, where the address asks for it: test/address-page.test.js)
      assert.equal(snap.tc, 'c2.0.0.1_t2.0.0.1', 'the half-period shift is active');
      assert.equal(snap.dec, false, `${devId} (${scheme}) has dec=false`);
      assert.equal(snap.overflow, false, `${devId} (${scheme}) fits viewport width`);
      assert.ok(snap.inkPct > 1, `${devId} (${scheme}) renders non-blank ink (${snap.inkPct.toFixed(1)}%)`);
      assert.deepEqual(errors, [], `${devId} (${scheme}) had zero pageerrors`);
    } finally {
      await ctx.close();
    }
  }
});

test('default boot preserves printExplicit=false, clears tc on switch, and respects explicit #k=*642', { skip: !chromeBin }, async () => {
  const ctx = await browser.newContext({ ...contextOf(pick('laptop')[0]), serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    // 1. Bare boot -> switch to 33x: clears tc= and keeps printExplicit=false so #dec switches to pebbles.
    await openUrl(page);
    await typeSig(page, '33x', '33×');
    const st33x = await page.evaluate(() => window.orbiflow.state());
    assert.equal(st33x.print, 'jets', 'typing 33x from non-dec keeps jets until Cut');
    assert.ok(!/(^|&)tc=/.test(st33x.address), `tc cleared on switch to 33x (${st33x.address})`);
    await page.evaluate(() => {
      const dec = document.getElementById('dec');
      if (!dec?.checkVisibility({ visibilityProperty: true })) document.getElementById('tab-surface')?.click();
    });
    await page.locator('#dec').click();
    await page.waitForFunction(() => window.orbiflow.state().dec === true);
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles', '33x #dec after bare boot defaults to pebbles');

    // 2. Bare boot -> switch to 3333: opens in jets with no tc=, then #dec switches to pebbles.
    await openUrl(page);
    await typeSig(page, '3333', '3333');
    const st3333 = await page.evaluate(() => window.orbiflow.state());
    assert.equal(st3333.print, 'jets', '3333 after bare boot stays in jets');
    assert.ok(!/(^|&)tc=/.test(st3333.address), `tc cleared on switch to 3333 (${st3333.address})`);

    await page.evaluate(() => {
      const dec = document.getElementById('dec');
      if (!dec?.checkVisibility({ visibilityProperty: true })) document.getElementById('tab-surface')?.click();
    });
    await page.locator('#dec').click();
    await page.waitForFunction(() => window.orbiflow.state().dec === true);
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles', 'clicking #dec after bare boot switches to pebbles');

    // 3. Explicit #k=*642 without tc= does not inject tc=c2.0.0.1_t2.0.0.1.
    await openUrl(page, 'k=*642');
    const stExplicit = await page.evaluate(() => window.orbiflow.state());
    assert.equal(stExplicit.sig, '*642');
    assert.equal(stExplicit.print, 'jets');
    assert.equal(stExplicit.address, 'k=*642&p=k0-k1-k2&c=&print=jets', 'explicit #k=*642 omits tc=c2.0.0.1_t2.0.0.1');

    // The previous color-only opening is still a valid saved view.
    const old = DEFAULT_ADDRESS.split('_t')[0];
    await openUrl(page, old);
    assert.equal(await page.evaluate(() => window.orbiflow.state().address), old);
    assert.equal(await page.evaluate(() => window.orbiflow.tc().text), 'c2.0.0.1');

    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
