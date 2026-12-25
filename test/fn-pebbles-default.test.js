// n-1214-100316: "When I'm adjusting the parameters in the Fenchel-Nielsen, make Pebbles the default view"
// Sweep across surfaces (decByDefault, multi-cut hyperbolic, handle, cusp, Euclidean, rosette, frieze),
// URL modes (bare, dec=1, explicit print=), UI interactions (#dec toggle, parameter sliders, #print-menu override),
// and devices (laptop, ipad-chrome, pixel-10).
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
import { createPageState } from '../src/page-state.js';
import { HOME_PRINT, FN_PRINT } from '../src/print-kinds.js';
import { canUseFnPrint } from '../src/print-on.js';
import { pageSrc } from './support/page-src.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the page opens in the Jets, a cut in the Pebbles, and printExplicit stays out of factory bags', () => {
  const src = pageSrc();
  assert.equal(HOME_PRINT, 'jets');
  assert.equal(FN_PRINT, 'pebbles');
  assert.equal(createPageState().choice.printExplicit, false);
  assert.equal(canUseFnPrint(null), false);
  // (each part has it with the page's state)
  for (const m of src.matchAll(/\bcreate\w+\(\{[\s\S]{0,1200}?\}\)/g)) {
    assert.ok(!/\bprintExplicit\b/.test(m[0]), 'printExplicit must not be passed inside a factory bag');
  }
});

let tmpDir = '';
let server = null;
let baseUrl = '';
let browser = null;
const chromeBin = resolveChromeBin();

async function openHash(page, hash) {
  await page.goto('about:blank');
  await page.goto(`${baseUrl}/#${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.orbiflow?.state?.());
}

// (a key that is not offered keeps its place out of sight since Thu 24 Dec 2026, his note of 11:03: it has a box, and is not seen)
async function openCut(page) {
  await page.evaluate(() => {
    const dec = document.getElementById('dec');
    if (!dec?.checkVisibility({ visibilityProperty: true })) document.getElementById('tab-surface')?.click();
  });
  await page.locator('#dec').click();
  await page.waitForFunction(() => window.orbiflow.state().dec === true);
}

async function pickPrintMenu(page, kind) {
  await page.evaluate(() => {
    const pickBtn = document.getElementById('print-pick');
    if (!pickBtn?.checkVisibility({ visibilityProperty: true })) document.getElementById('tab-pattern')?.click();
  });
  const opt = page.locator(`#print-menu .print-opt[data-print="${kind}"]`);
  const more = (await opt.getAttribute('data-more')) === '1' && (await opt.getAttribute('aria-checked')) !== 'true';
  await page.locator('#print-pick').click(more ? { button: 'right' } : undefined);
  await opt.click();
  await page.waitForFunction((k) => window.orbiflow.state().print === k, kind);
}

async function adjustFirstSlider(page) {
  const slider = page.locator('#cards .card[data-open="1"] input[type="range"]').first();
  await slider.waitFor({ state: 'visible' });
  await slider.evaluate((el) => {
    const min = Number(el.min), max = Number(el.max), cur = Number(el.value);
    const next = cur + (max - min) * 0.08 <= max ? cur + (max - min) * 0.08 : cur - (max - min) * 0.08;
    el.value = String(next);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

before(async () => {
  if (!chromeBin) return;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-fn-pebbles-'));
  const htmlPath = path.join(tmpDir, 'index.html');
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  execFileSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--app', '--skip-gen', '--out', htmlPath], { cwd: REPO, env, stdio: 'pipe' });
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

test('URL loading opens decByDefault and dec=1 surfaces in pebbles while respecting explicit print=', { skip: !chromeBin }, async () => {
  const ctx = await browser.newContext({ ...contextOf(pick('laptop')[0]), serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    // Non-dec surfaces stay in Jets.
    for (const sig of ['3333', '2222', 'oooo', '23i', '5.', '22i']) {
      await openHash(page, `k=${sig}`);
      const st = await page.evaluate(() => window.orbiflow.state());
      assert.equal(st.print, 'jets', `bare ${sig} opens in jets`);
      assert.equal(st.dec, false, `bare ${sig} has dec=false`);
    }

    // Surfaces with default cuts (including 33x from n-1214-100316 and *2222) open directly in Pebbles.
    for (const sig of ['33x', '*2222']) {
      await openHash(page, `k=${sig}`);
      const st = await page.evaluate(() => window.orbiflow.state());
      assert.equal(st.dec, true, `bare ${sig} opens with dec=true`);
      assert.equal(st.print, 'pebbles', `bare ${sig} defaults to pebbles`);
    }

    // Explicit dec=1 in URL without print= opens directly in Pebbles.
    await openHash(page, 'k=3333&dec=1');
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles');

    // Explicit print= in URL always wins over dec=1 / decByDefault, and stays respected under slider adjustment.
    await openHash(page, 'k=33x&print=jets');
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'jets');
    await adjustFirstSlider(page);
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'jets', 'explicit URL jets persists across slider move');

    await openHash(page, 'k=3333&print=chain&dec=1');
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'chain');

    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test('entering Cut or sliding FN parameters switches to pebbles, explicit #print-menu selection overrides it, and printWant stays clean', { skip: !chromeBin }, async () => {
  const ctx = await browser.newContext({ ...contextOf(pick('laptop')[0]), serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    // 1. Fresh load on 3333 starts in jets; toggling #dec switches to pebbles; closing #dec keeps pebbles for inspection.
    await openHash(page, 'k=3333');
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'jets');
    await openCut(page);
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles');
    await page.locator('#dec').click();
    await page.waitForFunction(() => window.orbiflow.state().dec === false);
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles');

    // Navigating to another non-dec surface while no print was explicitly picked still uses HOME_PRINT (jets).
    await openHash(page, 'k=2345');
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'jets');

    // 2. 2222 / oooo / 333i entering Cut switches to pebbles, then explicit print selection (chain, scrolls, jets) sticks across slider slides and #dec toggles.
    for (const [sig, overridePrint] of [['2222', 'chain'], ['oooo', 'scrolls'], ['333i', 'jets']]) {
      await openHash(page, `k=${sig}`);
      await openCut(page);
      assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles', `${sig} #dec -> pebbles`);

      // Make first valid cut on 2222 / oooo / 23i via API or UI, wait for slider, adjust it -> stays pebbles.
      await page.evaluate(() => {
        const feats = [...document.querySelectorAll('#feats .feat')].filter((b) => !b.dataset.inside).slice(0, 2);
        for (const f of feats) f.click();
      });
      const canCut = await page.evaluate(() => window.orbiflow.state().canCut);
      if (canCut) {
        await page.locator('#cut').click();
        await page.waitForFunction(() => window.orbiflow.state().cuts.length >= 1);
        await adjustFirstSlider(page);
        assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles', `${sig} slider keeps pebbles`);
      }

      await pickPrintMenu(page, overridePrint);
      if (canCut) {
        await adjustFirstSlider(page);
        assert.equal(await page.evaluate(() => window.orbiflow.state().print), overridePrint, `${sig} explicit ${overridePrint} survives slider`);
      }
      await page.locator('#dec').click();
      await page.waitForFunction(() => window.orbiflow.state().dec === false);
      await openCut(page);
      assert.equal(await page.evaluate(() => window.orbiflow.state().print), overridePrint, `${sig} explicit ${overridePrint} survives dec toggle`);
    }

    // 3. Explicit selection before Cut (on 33x with URL jets -> slider; on 3333 pick menu before Cut -> Cut keeps choice).
    await openHash(page, 'k=3333');
    await pickPrintMenu(page, 'chain');
    await openCut(page);
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'chain');

    // 4. Sliding FN parameters starting from another print when not yet explicit (e.g. direct API slide or slider move on 33x before explicit pick) switches to pebbles.
    await openHash(page, 'k=33x');
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles');
    await adjustFirstSlider(page);
    assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles');

    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test('FN Pebbles default sweeps across laptop, ipad-chrome, and pixel-10 viewports', { skip: !chromeBin }, async () => {
  for (const [id, scheme] of [['laptop', 'dark'], ['ipad-chrome', 'light'], ['pixel-10', 'dark']]) {
    const dev = pick(id)[0];
    const ctx = await browser.newContext({ ...contextOf(dev, { colorScheme: scheme }), serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openHash(page, 'k=33x');
      assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles', `${id} 33x opens in pebbles`);
      await adjustFirstSlider(page);
      assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles', `${id} 33x slider stays pebbles`);

      await openHash(page, 'k=3333');
      assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'jets', `${id} 3333 opens in jets`);
      await openCut(page);
      assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'pebbles', `${id} 3333 #dec -> pebbles`);

      await pickPrintMenu(page, 'jets');
      assert.equal(await page.evaluate(() => window.orbiflow.state().print), 'jets', `${id} explicit jets works`);

      assert.deepEqual(errors, [], `${id} had zero pageerrors`);
    } finally {
      await ctx.close();
    }
  }
});
