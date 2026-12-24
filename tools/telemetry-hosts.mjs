#!/usr/bin/env node
// telemetry-hosts.mjs — does the live page report to the collector, from both of its hosts?
//
// His words, Fri 11 Dec 2026: "Make sure that, for both SpaceSheep and regular GitHub, the telemetry is being
// logged." This opens each live address as a visitor opens it (no word in the address; the automation flag is
// hidden, because the page reports nothing when it is driven), makes one stroke over the picture, and waits for
// the page's own post. It says whether the page started its telemetry by itself, and whether each episode it
// posted says app `orbiflow`, the host, the origin and the build. It also asks for the small file beside the page,
// as a tab left open does (src/build-watch.js), and says whether that names the same build: a host may go on
// giving its copy of the last one for five minutes, and is waited for.
//
// Nothing reaches the collector: the post is answered inside the browser, so a headless Chrome's frames never
// stand among his devices' hotspots. Whether the collector holds what his devices sent is asked with --read.
//
//   node tools/telemetry-hosts.mjs                 both hosts; the build is the one docs/index.html holds
//   node tools/telemetry-hosts.mjs --build <sha>   the build each address must show (--build any: whichever)
//   node tools/telemetry-hosts.mjs --host spacesheep
//   node tools/telemetry-hosts.mjs --require-load  check episode context even if pressure is blocked
//   node tools/telemetry-hosts.mjs --require-pan   check camera samples on the actual drag
//   node tools/telemetry-hosts.mjs --require-probe  check browser timestamp mode on each episode
//   node tools/telemetry-hosts.mjs --require-counter  check the bar state and cumulative count
//   node tools/telemetry-hosts.mjs --read          also: how many episodes of that build the collector holds
//                                                  from each host (two narrow questions; it limits its reads)
// Run it after every publish. Exit 0 when both hosts report; 1 when one does not; 2 for a wrong call.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { HOSTS, INGEST_PATH, episodesOfBody, verdict, visitPublishedBuild } from './lib/telemetry-hosts.mjs';
import { STAMP_FILE, readStamp, servedAt } from '../src/build-watch.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://fn-telemetry.mathornament.workers.dev';
const opt = { build: '', host: '', read: false };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--build') opt.build = argv[++i] || '';
  else if (a === '--host') opt.host = argv[++i] || '';
  else if (a === '--read') opt.read = true;
  else if (a === '--require-load') opt.requireLoad = true;
  else if (a === '--require-pan') opt.requirePan = true;
  else if (a === '--require-probe') opt.requireProbe = true;
  else if (a === '--require-image') opt.requireImage = true;
  else if (a === '--require-counter') opt.requireCounter = true;
  else { console.error(`unknown argument ${a}\nusage: node tools/telemetry-hosts.mjs [--build <sha>|any] [--host github-pages|spacesheep] [--read] [--require-load] [--require-pan] [--require-counter] [--require-image] [--require-probe]`); process.exit(2); }
}
if (!opt.build) {
  const built = path.join(here, '..', 'docs', 'index.html');
  const m = fs.existsSync(built) ? /__ORBIFLOW_BUILD__\s*=\s*"([^"]+)"/.exec(fs.readFileSync(built, 'utf8')) : null;
  opt.build = m ? m[1] : 'any';
}
const build = opt.build === 'any' ? '' : opt.build;
const targets = HOSTS.filter((t) => !opt.host || t.host === opt.host);
if (!targets.length) { console.error(`no such host: ${opt.host}`); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The frame the page runs in: the top one on GitHub Pages, Spacesheep's inner one there. */
async function appFrame(page, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    for (const f of page.frames()) {
      try { if (await f.evaluate(() => typeof window.orbiflow === 'object' && !!window.orbiflow && !!window.orbiflow.skipLog)) return f; } catch { /* a frame on its way */ }
    }
    await sleep(500);
  }
  return null;
}

async function visit(browser, target, deadline) {
  const seen = { state: null, episodes: [], asked: false, errors: [] };
  // (a headless Chrome says so in its own name too, and for such a one the page sends nothing: src/skip-log-format.js, isDriven)
  const userAgent = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version().split('.')[0]}.0.0.0 Safari/537.36`;
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, userAgent });
  await context.addInitScript(() => {
    try { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true }); } catch { /* as it is */ }
  });
  // the page's post goes no further than this browser
  await context.route((url) => url.pathname.endsWith(INGEST_PATH), async (route) => {
    const req = route.request();
    if (req.method() === 'POST') seen.episodes.push(...episodesOfBody(req.postData()));
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true,"inserted":0,"ids":[]}' });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => seen.errors.push(String((e && e.message) || e).slice(0, 200)));
  try {
    await page.goto(target.url, { waitUntil: 'load', timeout: 90000 });
    const frame = await appFrame(page, 90000);
    if (!frame) return seen;
    seen.state = await frame.evaluate(() => ({
      origin: location.origin, webdriver: navigator.webdriver, build: String(window.__ORBIFLOW_BUILD__ || ''),
      endpoint: window.orbiflow.skipLog.getEndpoint(), search: location.search, hash: location.hash,
    }));
    if (build && seen.state.build !== build) {
      seen.skippedBuild = true;
      return seen; // finally closes this context before the next attempt
    }
    await sleep(4000);                                   // a visit's own episode ends two seconds after the first view
    const box = frame === page.mainFrame() ? { x: 0, y: 0, width: 1280, height: 860 } : await (await frame.frameElement()).boundingBox();
    const cx = box.x + box.width * 0.5, cy = box.y + box.height * 0.55;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 30; i++) { await page.mouse.move(cx + i * 5, cy + i * 2); await sleep(16); }
    await page.mouse.up();
    // (the page ends a stroke's episode 12 s after the stroke and holds a batch up to 15 s: it is given a minute)
    const posted = async (ms) => {
      const until = Date.now() + ms;
      while (Date.now() < until) { if (seen.episodes.some((e) => e.primaryAction === 'drag')) return true; await sleep(1000); }
      return seen.episodes.length > 0;
    };
    if (!(await posted(60000))) {
      seen.asked = true;
      await frame.evaluate(() => { window.orbiflow.skipLog.flush('manual'); });
      await posted(30000);
    }
    const beside = async () => {
      const text = await frame.evaluate(async (u) => { try { const r = await fetch(u, { cache: 'no-store' }); return r.ok ? await r.text() : ''; } catch { return ''; } }, new URL(STAMP_FILE, servedAt(frame.url())).href);
      return readStamp(text)?.build || '';
    };
    while ((seen.beside = await beside()) !== seen.state.build) {
      const left = deadline - Date.now();
      if (left <= 0) break;
      await sleep(Math.min(15000, left));
    }
  } catch (e) {
    seen.errors.push(String((e && e.message) || e).slice(0, 300));
  } finally {
    await context.close();
  }
  return seen;
}

/** How many episodes of a build the collector holds from one host, and from which devices (never whose). */
async function held(target) {
  const u = `${API}/api/episodes?app=orbiflow&host=${target.host}${build ? `&buildId=${encodeURIComponent(build)}` : ''}&compact=1&limit=50&fresh=${Date.now()}`;
  const res = await fetch(u);
  if (!res.ok) return `the collector answered ${res.status}`;
  const d = await res.json();
  const eps = d.episodes || [];
  const devices = [...new Set(eps.map((e) => e.deviceLabel || e.deviceName || '?'))];
  return eps.length ? `${d.total ?? eps.length} episode${(d.total ?? eps.length) === 1 ? '' : 's'}, from ${devices.slice(0, 4).join('; ')}${devices.length > 4 ? ` and ${devices.length - 4} more` : ''}` : 'none yet (no device has used this build there)';
}

const { chromium } = await loadPlaywright();
// (the one launch that hides the automation flag: so it names how the collector is answered, inside the browser; the
// route in visit() reads the posts first, and Chromium's rule of tools/lib/playwright.mjs stops what a route misses)
const browser = await chromium.launch({
  executablePath: resolveChromeBin(), headless: true, collector: 'answered',
  ignoreDefaultArgs: ['--enable-automation'], args: ['--disable-blink-features=AutomationControlled'],
});
let bad = 0;
for (const t of targets) {
  const seen = await visitPublishedBuild(deadline => visit(browser, t, deadline), build, { sleep });
  console.log(`${t.host}  ${t.url}`);
  for (const l of verdict(t, seen, { build, requireLoad: opt.requireLoad, requirePan: opt.requirePan, requireCounter: opt.requireCounter, requireImage: opt.requireImage, requireProbe: opt.requireProbe })) { if (!l.ok) bad += 1; console.log(`  ${l.ok ? 'ok  ' : 'FAIL'} ${l.what}`); }
  for (const e of seen.errors) console.log(`  note: ${e}`);
  if (opt.read && !seen.skippedBuild) {
    try { console.log(`  held by the collector${build ? ` for build ${build}` : ''}: ${await held(t)}`); } catch (e) { console.log(`  the collector could not be asked: ${e.message}`); }
  }
}
await browser.close();
console.log(bad ? `${bad} FAILED` : `both hosts report as Orbiflow${build ? ` (build ${build})` : ''}`.replace(/^both hosts/, targets.length === 2 ? 'both hosts' : targets[0].host));
process.exit(bad ? 1 : 0);
