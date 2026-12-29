#!/usr/bin/env node
// check-hyperbolic-orbifolds.mjs — Math, data, responsive layout, interactive UI,
// image decoding, touch target, and Orbiflow deep-link checks for
// docs/hyperbolic-orbifolds-by-area/{index.html,data.json}.
//
// Uses exclusively tools/lib/playwright.mjs (loadPlaywright + resolveChromeBin)
// and tools/lib/devices.mjs (DEVICES + contextOf) so collector guard passes.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { DEVICES, contextOf } from './lib/devices.mjs';
import {
  canonicalKey,
  exactAreaOf,
  compareByTileArea,
} from './lib/hyperbolic-area-math.mjs';
import { parseSignature } from '../src/signature.js';
import { FAMOUS } from '../src/famous-data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const DOCS_DIR = path.join(REPO_ROOT, 'docs');
const PAGE_DIR = path.join(DOCS_DIR, 'hyperbolic-orbifolds-by-area');
const DATA_PATH = path.join(PAGE_DIR, 'data.json');
const HTML_PATH = path.join(PAGE_DIR, 'index.html');
const TILES_DIR = path.join(PAGE_DIR, 'tiles');

const HYP_CATS = new Set([
  'hyperbolic-triangles',
  'modular-cusped',
  'funnels-schottky',
  'surfaces-moduli',
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function parseArgs(argv) {
  const opts = { shotsDir: null, skipDeepLinks: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--shots-dir') opts.shotsDir = argv[++i];
    else if (a === '--skip-deep-links') opts.skipDeepLinks = true;
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node tools/check-hyperbolic-orbifolds.mjs [--shots-dir <dir>] [--skip-deep-links]');
      process.exit(0);
    } else {
      throw new Error(`Unknown flag: ${a}`);
    }
  }
  return opts;
}

function startServer(rootDir) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let rel = decodeURIComponent(reqUrl.pathname);
      if (rel.endsWith('/')) rel += 'index.html';
      const target = path.resolve(rootDir, '.' + rel);
      if (!target.startsWith(rootDir + path.sep) && target !== rootDir) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(target).pipe(res);
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function checkDataAndStaticHtml() {
  console.log('[1/4] Checking math, catalog membership, tiles, and static HTML...');
  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const html = fs.readFileSync(HTML_PATH, 'utf8');

  assert.equal(data.entries.length, data.meta.total, 'The page counts its entries');
  const finite = data.entries.filter((e) => !e.area.isInfinite);
  const infinite = data.entries.filter((e) => e.area.isInfinite);
  const inCat = data.entries.filter((e) => e.inCatalog);
  const outCat = data.entries.filter((e) => !e.inCatalog);

  assert.deepEqual([finite.length, infinite.length, inCat.length, outCat.length], [data.meta.finiteCount, data.meta.infiniteCount, data.meta.inCatalogCount, data.meta.notInCatalogCount], 'and those of each kind');
  assert.ok(finite.length > 80 && infinite.length > 10 && inCat.length > 75 && outCat.length > 15, `${finite.length}, ${infinite.length}, ${inCat.length}, ${outCat.length}`);
  const listed = new Set(FAMOUS.entries.map((e) => e.id));
  assert.deepEqual(inCat.filter((e) => !listed.has(e.id)).map((e) => e.id), [], 'nothing is told to be in the catalog that has left it: node tools/build-hyperbolic-area.mjs');

  // Unique canonicalKeys and IDs
  const keys = new Set();
  const ids = new Set();
  for (const e of data.entries) {
    const recomputedKey = canonicalKey(e.ascii);
    assert.equal(e.canonicalKey, recomputedKey, `canonicalKey mismatch for ${e.id}`);
    assert.ok(!keys.has(recomputedKey), `Duplicate canonicalKey: ${recomputedKey}`);
    keys.add(recomputedKey);

    assert.ok(!ids.has(e.id), `Duplicate id: ${e.id}`);
    ids.add(e.id);

    // Exact area match
    const exact = exactAreaOf(e.ascii);
    assert.equal(e.area.isInfinite, exact.isInfinite, `isInfinite mismatch on ${e.id}`);
    assert.equal(e.area.piText, exact.piText, `piText mismatch on ${e.id}`);
    assert.equal(e.area.corePiText, exact.corePiText, `corePiText mismatch on ${e.id}`);
    assert.equal(e.area.chiText, exact.chiText, `chiText mismatch on ${e.id}`);
    assert.equal(e.area.dimT, exact.dimT, `dimT mismatch on ${e.id}`);
    if (!exact.isInfinite) {
      assert.equal(BigInt(e.area.num), exact.num, `num mismatch on ${e.id}`);
      assert.equal(BigInt(e.area.den), exact.den, `den mismatch on ${e.id}`);
    }
    assert.equal(BigInt(e.area.coreNum), exact.coreNum, `coreNum mismatch on ${e.id}`);
    assert.equal(BigInt(e.area.coreDen), exact.coreDen, `coreDen mismatch on ${e.id}`);

    // Tile existence
    const tileFile = path.join(TILES_DIR, `${e.id}.webp`);
    assert.ok(fs.existsSync(tileFile), `Missing tile ${tileFile}`);

    // URL format checks
    assert.ok(e.orbiflowUrl.includes('print=pebbles&marks=1'), `Missing pebbles&marks=1 in ${e.id}`);
    assert.ok(!e.orbiflowUrl.includes('print=scrolls'), `Found print=scrolls in ${e.id}`);
    if (e.altUrl) {
      assert.ok(e.altUrl.includes('print=pebbles&marks=1'), `Missing pebbles&marks=1 in altUrl of ${e.id}`);
      assert.ok(!e.altUrl.includes('print=scrolls'), `Found print=scrolls in altUrl of ${e.id}`);
    }

    // Parse URL #k= token
    const hashMatch = e.orbiflowUrl.match(/#k=([^&]+)/);
    assert.ok(hashMatch, `Missing #k= in ${e.orbiflowUrl}`);
    const parsed = parseSignature(hashMatch[1]);
    assert.equal(parsed.error, undefined, `Token parse error for ${e.id} (${hashMatch[1]}): ${parsed.error}`);
    assert.equal(canonicalKey(parsed), recomputedKey, `Token round-trip mismatch for ${e.id}`);
  }

  // Exact ascending BigInt sort verification
  for (let i = 1; i < data.entries.length; i++) {
    const a = data.entries[i - 1];
    const b = data.entries[i];
    const cmp = compareByTileArea(
      { ...a, area: { ...a.area, num: a.area.num === null ? null : BigInt(a.area.num), den: a.area.den === null ? null : BigInt(a.area.den), coreNum: BigInt(a.area.coreNum), coreDen: BigInt(a.area.coreDen) } },
      { ...b, area: { ...b.area, num: b.area.num === null ? null : BigInt(b.area.num), den: b.area.den === null ? null : BigInt(b.area.den), coreNum: BigInt(b.area.coreNum), coreDen: BigInt(b.area.coreDen) } },
    );
    assert.ok(cmp < 0, `Sort violation between #${a.rank} (${a.sig}) and #${b.rank} (${b.sig})`);
  }

  // Also explicitly verify finite rational monotonicity
  for (let i = 1; i < finite.length; i++) {
    const a = finite[i - 1];
    const b = finite[i];
    assert.ok(
      BigInt(a.area.num) * BigInt(b.area.den) <= BigInt(b.area.num) * BigInt(a.area.den),
      `Finite area non-monotonic at ${a.sig} -> ${b.sig}`,
    );
  }
  for (let i = 1; i < infinite.length; i++) {
    const a = infinite[i - 1];
    const b = infinite[i];
    assert.ok(
      BigInt(a.area.coreNum) * BigInt(b.area.coreDen) <= BigInt(b.area.coreNum) * BigInt(a.area.coreDen),
      `Infinite core area non-monotonic at ${a.sig} -> ${b.sig}`,
    );
  }

  // Cross-check against src/famous-data.js
  const famousHypKeys = new Set();
  for (const fe of FAMOUS.entries) {
    if (HYP_CATS.has(fe.cat)) {
      const k = canonicalKey(fe.ascii);
      famousHypKeys.add(k);
      const match = data.entries.find((e) => e.canonicalKey === k);
      assert.ok(match, `Catalog entry ${fe.id} (${fe.sig}, key=${k}) missing from data.json`);
      assert.equal(match.inCatalog, true, `Catalog entry ${fe.id} (${fe.sig}) not marked inCatalog:true`);
    }
  }
  for (const e of outCat) {
    assert.ok(!famousHypKeys.has(e.canonicalKey), `Non-catalog entry ${e.id} (${e.sig}) actually exists in src/famous-data.js`);
  }

  // HTML hygiene checks
  assert.ok(!html.includes('<ai>'), 'Deployed HTML must NOT contain <ai> tag');
  assert.ok(!html.includes('print=scrolls'), 'HTML must not contain print=scrolls');
  assert.ok(html.includes('<meta name="viewport"'), 'Missing viewport meta tag');
  assert.ok(!/<(?:script[^>]+src|link[^>]+rel="stylesheet"[^>]+href|img[^>]+src)=["']https?:/i.test(html), 'Found external CDN asset in HTML');

  const scriptMatch = html.match(/<script id="orbifolds-data" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'Missing embedded #orbifolds-data script');
  assert.ok(!scriptMatch[1].includes('<'), 'Unescaped < inside embedded JSON');
  const embedded = JSON.parse(scriptMatch[1]);
  assert.equal(embedded.entries.length, data.entries.length, 'Embedded JSON entry count mismatch');

  // Static HTML has every <li class="entry-row"> pre-rendered
  const cardMatches = html.match(/class="entry-row(?:\s|")/g) || [];
  assert.equal(cardMatches.length, data.entries.length, `Expected ${data.entries.length} pre-rendered cards, found ${cardMatches.length}`);

  console.log(`  OK: ${data.entries.length} entries (${finite.length} finite, ${infinite.length} infinite), ${inCat.length} catalog (${famousHypKeys.size} H entries verified), ${outCat.length} non-catalog, a tile and a token parsed for each.`);
  return data;
}

async function checkResponsive(browser, baseUrl, { total }) {
  console.log(`[2/4] Checking responsive layout across ${DEVICES.length} DEVICES profiles (Chromium, light theme)...`);
  const pageUrl = `${baseUrl}/hyperbolic-orbifolds-by-area/`;
  const results = [];

  for (const dev of DEVICES) {
    const ctx = await browser.newContext(contextOf(dev, { colorScheme: 'light' }));
    const page = await ctx.newPage();
    const errors = [];
    const failedReqs = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('response', (res) => {
      if (res.url().startsWith(baseUrl) && res.status() >= 400) {
        failedReqs.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto(pageUrl, { waitUntil: 'load' });
    await page.waitForTimeout(150);

    const metrics = await page.evaluate(() => {
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      const badImages = [];
      for (const img of document.querySelectorAll('img')) {
        const r = img.getBoundingClientRect();
        if (r.width > 0 && r.bottom > 0 && r.top < window.innerHeight * 1.5) {
          if (!img.complete || img.naturalWidth === 0) badImages.push(img.getAttribute('src'));
        }
      }
      const smallTargets = [];
      const checkSel = 'header a, header button, .filter-bar button, .filter-bar input, .links a';
      for (const el of document.querySelectorAll(checkSel)) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        // Skip hidden search clear etc.
        if (r.height < 43.5) {
          smallTargets.push({ text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30), h: Math.round(r.height * 10) / 10 });
        }
      }
      return {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        overflow,
        badImages,
        smallTargets: smallTargets.slice(0, 6),
        smallTargetCount: smallTargets.length,
        cards: document.querySelectorAll('.entry-row').length,
      };
    });

    await ctx.close();
    assert.equal(errors.length, 0, `${dev.id} pageerrors: ${errors.join('; ')}`);
    assert.equal(failedReqs.length, 0, `${dev.id} failed requests: ${failedReqs.join('; ')}`);
    assert.ok(metrics.overflow <= 1, `${dev.id} horizontal overflow: scrollWidth=${metrics.scrollW} innerWidth=${metrics.innerW}`);
    assert.equal(metrics.badImages.length, 0, `${dev.id} broken visible images: ${metrics.badImages.join(', ')}`);
    assert.equal(metrics.cards, total, `${dev.id} card count mismatch`);

    results.push({ id: dev.id, w: metrics.innerW, overflow: metrics.overflow, smallTargetCount: metrics.smallTargetCount, smallTargets: metrics.smallTargets });
    const targetNote = metrics.smallTargetCount ? ` [tap<44: ${metrics.smallTargetCount} e.g. ${metrics.smallTargets[0].text}=${metrics.smallTargets[0].h}px]` : '';
    console.log(`  OK ${dev.id} (${dev.viewport.width}x${dev.viewport.height}): overflow=${metrics.overflow}px${targetNote}`);
  }
  return results;
}

async function checkInteractiveAndShots(browser, baseUrl, { total, inCatalogCount, notInCatalogCount, kindCounts }, shotsDir) {
  console.log(`[3/4] Checking interactive features, all ${total} WebP decodes, and capturing screenshots...`);
  const pageUrl = `${baseUrl}/hyperbolic-orbifolds-by-area/`;

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, colorScheme: 'light' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(pageUrl, { waitUntil: 'load' });
  await page.waitForTimeout(200);

  // Desktop top screenshot
  if (shotsDir) {
    fs.mkdirSync(shotsDir, { recursive: true });
    await page.screenshot({ path: path.join(shotsDir, 'desktop-top.png') });
  }

  // Verify Symbol & area key toggle + Escape close
  await page.click('#key');
  assert.equal(await page.isVisible('#notation'), true, 'Notation panel should open');
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, 'desktop-key-open.png') });
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#notation'), false, 'Escape should close notation panel');

  // Verify Catalog filter pills
  const visCount = () => page.evaluate(() => Array.from(document.querySelectorAll('.entry-row')).filter((el) => !el.hidden).length);
  await page.click('[data-cat-filter="in"]');
  assert.equal(await visCount(), inCatalogCount, `In catalog should show ${inCatalogCount}`);
  await page.click('[data-cat-filter="out"]');
  assert.equal(await visCount(), notInCatalogCount, `Not in catalog should show ${notInCatalogCount}`);
  await page.click('[data-cat-filter="all"]');
  assert.equal(await visCount(), total, `All should show ${total}`);

  // Verify Kind filter pills
  for (const [k, exp] of Object.entries(kindCounts)) {
    await page.click(`[data-kind-filter="${k}"]`);
    assert.equal(await visCount(), exp, `Kind ${k} should show ${exp}`);
  }
  await page.click('[data-kind-filter="all"]');
  assert.equal(await visCount(), total, `All kinds should show ${total}`);

  // Search box tests
  for (const q of ['Escher', 'Takeuchi', '23i']) {
    await page.fill('#search-input', q);
    const n = await visCount();
    assert.ok(n >= 1, `Search "${q}" should match >= 1 entry (got ${n})`);
  }
  await page.fill('#search-input', 'zzznonexistent123');
  assert.equal(await visCount(), 0, 'Nonsense search should show 0');
  assert.equal(await page.isVisible('#empty-state'), true, 'Empty state should be visible');
  await page.click('#reset-filters');
  assert.equal(await visCount(), total, `Reset should restore ${total}`);

  // Scroll through entire page to force lazy image decoding & verify ALL tiles decode at 320x320
  await page.evaluate(async () => {
    document.querySelectorAll('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; });
    const imgs = Array.from(document.querySelectorAll('.entry-row img'));
    await Promise.all(imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise((res) => {
        img.addEventListener('load', res, { once: true });
        img.addEventListener('error', res, { once: true });
      });
    }));
  });
  const imgAudit = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('.entry-row img'));
    const bad = imgs.filter((i) => !i.complete || i.naturalWidth !== 320 || i.naturalHeight !== 320)
      .map((i) => ({ src: i.getAttribute('src'), w: i.naturalWidth, h: i.naturalHeight }));
    return { total: imgs.length, bad };
  });
  assert.equal(imgAudit.total, total, `Expected ${total} entry thumbnails`);
  assert.equal(imgAudit.bad.length, 0, `Bad thumbnails: ${JSON.stringify(imgAudit.bad)}`);

  // Mid screenshot around *238 + *239 (showing amber Not in catalog badge & hollow dot!)
  if (shotsDir) {
    await page.evaluate(() => {
      const el = document.getElementById('star-238');
      const barH = document.querySelector('.filter-bar').getBoundingClientRect().height;
      window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - barH - 8), behavior: 'instant' });
    });
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(shotsDir, 'desktop-cards-mid.png') });

    // Funnels section screenshot
    await page.evaluate(() => {
      const el = document.getElementById('sec-infinite');
      const barH = document.querySelector('.filter-bar').getBoundingClientRect().height;
      window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - barH - 4), behavior: 'instant' });
    });
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(shotsDir, 'desktop-funnels.png') });
  }

  // Strip plot dot click jump
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(150);
  await page.click('.plot-dot[data-id="nc-o3"]');
  await page.waitForTimeout(450);
  const o3Flashed = await page.evaluate(() => document.getElementById('nc-o3').classList.contains('is-flash'));
  assert.equal(o3Flashed, true, 'Clicking strip plot dot should flash target entry');

  // Lightbox open / Escape close
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(100);
  await page.click('#star-237 .disc-btn');
  assert.equal(await page.evaluate(() => document.getElementById('lightbox').open), true, 'Lightbox should open');
  if (shotsDir) {
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(shotsDir, 'desktop-lightbox.png') });
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.getElementById('lightbox').open), false, 'Escape should close lightbox');

  // Compact table toggle
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.click('#view-table');
  await page.waitForTimeout(200);
  const tableRows = await page.evaluate(() => document.querySelectorAll('.compact-table tbody tr').length);
  assert.equal(tableRows, total, `Expected ${total} table rows, found ${tableRows}`);
  if (shotsDir) {
    await page.evaluate(() => {
      const el = document.getElementById('finite-table-wrap');
      const barH = document.querySelector('.filter-bar').getBoundingClientRect().height;
      window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - barH - 8), behavior: 'instant' });
    });
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(shotsDir, 'desktop-table.png') });
  }
  await page.click('#view-cards');
  assert.equal(await page.isVisible('#finite-list'), true, 'Cards list should be visible again');

  assert.equal(errors.length, 0, `Desktop interactive pageerrors: ${errors.join('; ')}`);
  await ctx.close();

  // Mobile screenshots (Pixel 10 profile)
  if (shotsDir) {
    const pixel = DEVICES.find((d) => d.id === 'pixel-10');
    const mCtx = await browser.newContext(contextOf(pixel, { colorScheme: 'light' }));
    const mPage = await mCtx.newPage();
    await mPage.goto(pageUrl, { waitUntil: 'load' });
    await mPage.waitForTimeout(200);
    await mPage.screenshot({ path: path.join(shotsDir, 'mobile-top.png') });
    await mPage.evaluate(() => {
      const el = document.getElementById('nc-star-239');
      window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 16), behavior: 'instant' });
    });
    await mPage.waitForTimeout(200);
    await mPage.screenshot({ path: path.join(shotsDir, 'mobile-cards.png') });
    await mCtx.close();
  }

  console.log(`  OK: All filters, search, empty state, reset, ${total}/${total} WebP decodes (320×320), plot jump, lightbox, key panel, and table toggle passed.`);
}

async function checkDeepLinks(browser, baseUrl, data) {
  console.log('[4/4] Validating live Orbiflow deep links against local docs/index.html...');
  // Representative sweep: ALL non-catalog + 12 diverse catalog + 23i UHP altUrl
  const nonCat = data.entries.filter((e) => !e.inCatalog);
  const sampleIds = [
    'star-237',
    'star-238',
    '23i',
    '2-3-30',
    'star-222222',
    'star-22-star',
    'oo',
    'ooooooo',
    '22f',
    'star-bar-3',
    'fff',
    'oof',
  ];
  const sampleCat = sampleIds.map((id) => data.entries.find((e) => e.id === id)).filter(Boolean);
  const targets = [...nonCat, ...sampleCat];
  const extraChecks = [{ id: '23i-uhp', sig: '23∞', canonicalKey: '23∞', url: 'https://yaroslavvb.github.io/orbiflow/#k=23i&chart=uhp&print=pebbles&marks=1' }];

  const ctx = await browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1, colorScheme: 'light' });
  const page = await ctx.newPage();
  const checked = [];

  const allCases = [
    ...targets.map((e) => ({ id: e.id, sig: e.sig, canonicalKey: e.canonicalKey, url: e.orbiflowUrl })),
    ...extraChecks,
  ];

  for (const tc of allCases) {
    const hash = tc.url.slice(tc.url.indexOf('#'));
    const localUrl = `${baseUrl}/index.html${hash}`;
    const errors = [];
    const onErr = (e) => errors.push(String(e));
    page.on('pageerror', onErr);
    // Navigate to about:blank first so hash changes always trigger full initial load
    await page.goto('about:blank');
    await page.goto(localUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.orbiflow && typeof window.orbiflow.state === 'function'), { timeout: 15000 });
    const st = await page.evaluate(() => window.orbiflow.state());
    page.off('pageerror', onErr);

    assert.equal(errors.length, 0, `Deep-link pageerror on ${tc.id} (${hash}): ${errors.join('; ')}`);
    assert.ok(st && st.sig, `Empty window.orbiflow.state().sig on ${tc.id}`);
    const loadedKey = canonicalKey(st.sig);
    assert.ok(
      loadedKey === tc.canonicalKey,
      `Deep-link sig mismatch on ${tc.id}: expected ${tc.canonicalKey}, got ${st.sig} (key=${loadedKey})`,
    );
    checked.push(tc.id);
  }

  await ctx.close();
  console.log(`  OK: Verified ${checked.length} deep links (${nonCat.length} non-catalog + ${sampleCat.length} catalog + 23i UHP) with zero pageerrors.`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const data = checkDataAndStaticHtml();

  const { server, url: baseUrl } = await startServer(DOCS_DIR);
  const pw = await loadPlaywright();
  const executablePath = resolveChromeBin();
  const browser = await pw.chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    await checkResponsive(browser, baseUrl, data.meta);
    await checkInteractiveAndShots(browser, baseUrl, data.meta, opts.shotsDir);
    if (!opts.skipDeepLinks) {
      await checkDeepLinks(browser, baseUrl, data);
    }
    console.log('\nALL CHECKS PASSED.');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error('\nCHECK FAILED:', err);
  process.exit(1);
});
