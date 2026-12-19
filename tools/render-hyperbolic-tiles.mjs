#!/usr/bin/env node
// render-hyperbolic-tiles.mjs — render Poincaré disc thumbnails for hyperbolic orbifolds.
//
// Usage:
//   node tools/render-hyperbolic-tiles.mjs --calibrate
//   node tools/render-hyperbolic-tiles.mjs --print pebbles
//   node tools/render-hyperbolic-tiles.mjs --print pebbles --input path/to/non-catalog-hyp.json
//   node tools/render-hyperbolic-tiles.mjs --print pebbles --only star-237,23i --verify
//
// Launches Chromium strictly via loadPlaywright() + resolveChromeBin() from ./lib/playwright.mjs.
// Converts PNG captures to 320x320 WebP via /opt/homebrew/bin/cwebp -q 82 -resize 320 320.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { servePage } from './lib/serve.mjs';
import { FAMOUS } from '../src/famous-data.js';
import { parseSignature, classifySignature, sigTokenOf } from '../src/signature.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const DOCS_INDEX = path.join(REPO_ROOT, 'docs', 'index.html');
const DEFAULT_OUT = path.join(REPO_ROOT, 'docs', 'hyperbolic-orbifolds-by-area', 'tiles');
const CWEBP = '/opt/homebrew/bin/cwebp';
const DWEBP = '/opt/homebrew/bin/dwebp';
const WEBPINFO = '/opt/homebrew/bin/webpinfo';
const VIEWPORT = 720;
const TILE_SIZE = 320;
const MAX_CONCURRENCY = 4;

const CAL_SURFACES = [
  { id: 'star-237', ascii: '*237', token: '*237', label: '*237 (Siegel minimal)' },
  { id: '23i', ascii: '23i', token: '23i', label: '23∞ (Modular surface)' },
  { id: 'oo', ascii: 'oo', token: 'oo', label: 'oo (Genus-2 double torus)' },
  { id: 'fff', ascii: 'fff', token: 'fff', label: 'fff (Pair of pants)' },
];
const CAL_PRINTS = ['scrolls', 'pebbles', 'chain'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const opt = {
    calibrate: false,
    calOut: '',
    print: 'scrolls',
    inputs: [],
    only: null,
    out: DEFAULT_OUT,
    concurrency: 4,
    verify: false,
    verifyOnly: false,
    settle: 900,
    marks: '1',
    keepPng: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--calibrate') opt.calibrate = true;
    else if (a === '--cal-out') opt.calOut = path.resolve(argv[++i] || '');
    else if (a === '--print') opt.print = argv[++i] || opt.print;
    else if (a === '--input') opt.inputs.push(path.resolve(argv[++i] || ''));
    else if (a === '--only') opt.only = new Set((argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean));
    else if (a === '--out') opt.out = path.resolve(argv[++i] || '');
    else if (a === '--concurrency') opt.concurrency = Math.min(MAX_CONCURRENCY, Math.max(1, Number(argv[++i]) || 1));
    else if (a === '--settle') opt.settle = Math.max(0, Number(argv[++i]) || 0);
    else if (a === '--marks') opt.marks = String(argv[++i] ?? '1');
    else if (a === '--verify') opt.verify = true;
    else if (a === '--verify-only') opt.verifyOnly = true;
    else if (a === '--keep-png') opt.keepPng = true;
    else {
      console.error(`Unknown argument: ${a}`);
      process.exit(2);
    }
  }
  return opt;
}

function catalogEntries() {
  return FAMOUS.entries
    .map((e) => {
      const parsed = parseSignature(e.ascii);
      if (!parsed || parsed.error || classifySignature(parsed).kind !== 'H') return null;
      return { id: e.id, sig: e.sig, ascii: e.ascii, token: sigTokenOf(parsed) };
    })
    .filter(Boolean);
}

function loadEntries(inputs) {
  if (!inputs.length) return catalogEntries();
  const out = [];
  const seen = new Set();
  for (const file of inputs) {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const list = Array.isArray(raw) ? raw : (raw.entries || []);
    for (const e of list) {
      if (!e || !e.id || seen.has(e.id)) continue;
      seen.add(e.id);
      const token = e.token || (e.ascii ? sigTokenOf(parseSignature(e.ascii)) : e.sig);
      out.push({ id: e.id, sig: e.sig || token, ascii: e.ascii || token, token });
    }
  }
  return out;
}

async function hideChromePreservingVisibleCanvases(page) {
  await page.evaluate(() => {
    const stage = document.getElementById('stage2') || document.body;
    const canvases = [...stage.querySelectorAll('canvas')].filter((c) => {
      if (c.id === 'fps-c') return false;
      const cs = getComputedStyle(c);
      const r = c.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0 && r.width > 100 && r.height > 100;
    });
    // Hide everything outside the active canvas stack, keeping ancestors visible via visibility reset.
    const styleId = '__tile_hide_chrome__';
    let st = document.getElementById(styleId);
    if (!st) {
      st = document.createElement('style');
      st.id = styleId;
      document.head.appendChild(st);
    }
    st.textContent = `
      body * { visibility: hidden !important; }
      [data-tile-keep="1"] { visibility: visible !important; }
      #fps-c, .fps, .hud, header, nav, aside, footer, button, .toolbar, .panel, .sheet, .drawer, .toast, .badge, .pill, .controls {
        opacity: 0 !important;
        pointer-events: none !important;
      }
    `;
    document.querySelectorAll('[data-tile-keep="1"]').forEach((el) => el.removeAttribute('data-tile-keep'));
    for (const c of canvases) {
      c.setAttribute('data-tile-keep', '1');
    }
    // Make sure background of page is pure light paper (#fff or page's light bg).
  });
}

async function waitForDiscReady(page, settleMs) {
  await page.waitForFunction(() => window.orbiflow && typeof window.orbiflow.state === 'function', null, { timeout: 30000 });
  await page.evaluate(() => {
    try { window.orbiflow.setFull(true); } catch {}
  });
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const busy = await page.evaluate(() => {
      const s = window.orbiflow.state();
      return !s.sig || s.moving || s.settling;
    });
    if (!busy) break;
    await sleep(150);
  }
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  if (settleMs > 0) await sleep(settleMs);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** Detect tight square bounding box of the rendered disc inside a viewport screenshot. */
async function measureDiscClip(page) {
  const info = await page.evaluate(() => {
    const c2 = document.getElementById('c2');
    const r = c2 ? c2.getBoundingClientRect() : { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
    // Try inspecting c2 pixels if readable, to measure disc radius accurately (including rim).
    let disc = null;
    try {
      if (c2 && c2.width > 0 && c2.height > 0) {
        const ctx = c2.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          const w = c2.width, h = c2.height;
          const img = ctx.getImageData(0, 0, w, h).data;
          let minX = w, minY = h, maxX = -1, maxY = -1;
          for (let y = 0; y < h; y += 2) {
            const row = y * w * 4;
            for (let x = 0; x < w; x += 2) {
              const a = img[row + x * 4 + 3];
              if (a > 12) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
          if (maxX > minX && maxY > minY) {
            const sx = r.width / w, sy = r.height / h;
            disc = {
              x: r.x + minX * sx,
              y: r.y + minY * sy,
              w: (maxX - minX) * sx,
              h: (maxY - minY) * sy,
            };
          }
        }
      }
    } catch {}
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      c2Rect: { x: r.x, y: r.y, w: r.width, h: r.height },
      disc,
      bg: getComputedStyle(document.body).backgroundColor,
    };
  });
  // Compute square clip centered on the disc (or c2 rect), with small clean margin.
  const vw = info.vw, vh = info.vh;
  if (info.disc && info.disc.w > 200 && info.disc.h > 200) {
    const cx = info.disc.x + info.disc.w / 2;
    const cy = info.disc.y + info.disc.h / 2;
    const side = Math.min(vw, vh, Math.ceil(Math.max(info.disc.w, info.disc.h) * 1.04));
    const x = Math.max(0, Math.min(vw - side, Math.round(cx - side / 2)));
    const y = Math.max(0, Math.min(vh - side, Math.round(cy - side / 2)));
    return { x, y, width: side, height: side, detected: true, bg: info.bg, rawDisc: info.disc };
  }
  const side = Math.min(vw, vh);
  return { x: Math.round((vw - side) / 2), y: Math.round((vh - side) / 2), width: side, height: side, detected: false, bg: info.bg, rawDisc: info.disc };
}

async function renderOne(page, origin, entry, print, marks, settleMs) {
  const errors = [];
  const onErr = (e) => errors.push(String((e && e.message) || e));
  page.on('pageerror', onErr);
  try {
    const hash = `k=${encodeURIComponent(entry.token)}&print=${encodeURIComponent(print)}&marks=${encodeURIComponent(marks)}&theme=light`;
    await page.goto('about:blank');
    await page.goto(`${origin}/#${hash}`, { waitUntil: 'load', timeout: 60000 });
    await waitForDiscReady(page, settleMs);
    await hideChromePreservingVisibleCanvases(page);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const state = await page.evaluate(() => {
      const s = window.orbiflow.state();
      return { sig: s.sig, print: s.print, chart: s.chart, dark: s.dark };
    });
    const clip = await measureDiscClip(page);
    const png = await page.screenshot({
      type: 'png',
      clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height },
      scale: 'css',
    });
    return { png, state, clip, errors };
  } finally {
    page.off('pageerror', onErr);
  }
}

function pngToWebp(pngPath, webpPath) {
  fs.mkdirSync(path.dirname(webpPath), { recursive: true });
  execFileSync(CWEBP, ['-quiet', '-q', '82', '-resize', String(TILE_SIZE), String(TILE_SIZE), pngPath, '-o', webpPath], {
    stdio: 'pipe',
  });
}

function inspectWebp(webpPath) {
  if (!fs.existsSync(webpPath)) return { ok: false, reason: 'missing' };
  const size = fs.statSync(webpPath).size;
  if (size <= 1024) return { ok: false, size, reason: `too small (${size} bytes)` };
  let infoOut = '';
  try {
    infoOut = execFileSync(WEBPINFO, [webpPath], { encoding: 'utf8', stdio: 'pipe' });
  } catch (e) {
    return { ok: false, size, reason: `webpinfo failed: ${e.message}` };
  }
  const wMatch = infoOut.match(/Width:\s+(\d+)/);
  const hMatch = infoOut.match(/Height:\s+(\d+)/);
  const width = wMatch ? Number(wMatch[1]) : 0;
  const height = hMatch ? Number(hMatch[1]) : 0;
  if (width !== TILE_SIZE || height !== TILE_SIZE) {
    return { ok: false, size, width, height, reason: `wrong dimensions ${width}x${height}` };
  }
  // Decode raw RGB via dwebp -ppm to check not blank / solid white.
  const tmpPpm = path.join(os.tmpdir(), `orbiflow-chk-${process.pid}-${Math.random().toString(36).slice(2)}.ppm`);
  try {
    execFileSync(DWEBP, [webpPath, '-ppm', '-o', tmpPpm], { stdio: 'pipe' });
    const buf = fs.readFileSync(tmpPpm);
    // Skip PPM header (3 whitespace-separated tokens after P6: width, height, maxval)
    let pos = 0;
    let tokens = 0;
    while (pos < buf.length && tokens < 4) {
      while (pos < buf.length && (buf[pos] === 32 || buf[pos] === 10 || buf[pos] === 13 || buf[pos] === 9)) pos++;
      if (buf[pos] === 35) { while (pos < buf.length && buf[pos] !== 10) pos++; continue; }
      while (pos < buf.length && buf[pos] !== 32 && buf[pos] !== 10 && buf[pos] !== 13 && buf[pos] !== 9) pos++;
      tokens++;
    }
    pos++; // single whitespace after maxval
    const totalPixels = TILE_SIZE * TILE_SIZE;
    let nonWhite = 0;
    let sum = 0;
    let sumSq = 0;
    const step = 4;
    let sampled = 0;
    for (let i = 0; i < totalPixels; i += step) {
      const idx = pos + i * 3;
      if (idx + 2 >= buf.length) break;
      const r = buf[idx], g = buf[idx + 1], b = buf[idx + 2];
      if (r < 245 || g < 245 || b < 245) nonWhite++;
      const lum = (r + g + b) / 3;
      sum += lum;
      sumSq += lum * lum;
      sampled++;
    }
    const mean = sampled ? sum / sampled : 255;
    const variance = sampled ? Math.max(0, sumSq / sampled - mean * mean) : 0;
    const std = Math.sqrt(variance);
    const nonWhiteFrac = sampled ? nonWhite / sampled : 0;
    const ok = nonWhiteFrac >= 0.08 && std >= 8;
    return { ok, size, width, height, nonWhiteFrac: Number(nonWhiteFrac.toFixed(3)), std: Number(std.toFixed(1)), reason: ok ? '' : `looks blank (nonWhite=${nonWhiteFrac.toFixed(3)}, std=${std.toFixed(1)})` };
  } catch (e) {
    return { ok: false, size, width, height, reason: `dwebp decode failed: ${e.message}` };
  } finally {
    try { fs.unlinkSync(tmpPpm); } catch {}
  }
}

async function runCalibration(browser, origin, opt) {
  const calDir = opt.calOut || path.join(REPO_ROOT, 'tmp', 'tile-calibration');
  fs.mkdirSync(calDir, { recursive: true });
  const context = await browser.newContext({ viewport: { width: VIEWPORT, height: VIEWPORT }, deviceScaleFactor: 1, colorScheme: 'light' });
  const page = await context.newPage();
  const results = [];
  try {
    for (const s of CAL_SURFACES) {
      for (const print of CAL_PRINTS) {
        const res = await renderOne(page, origin, s, print, opt.marks, print === 'scrolls' ? 700 : 1200);
        const pngName = `${s.id}__${print}.png`;
        const pngPath = path.join(calDir, pngName);
        fs.writeFileSync(pngPath, res.png);
        const webpPath = path.join(calDir, `${s.id}__${print}.webp`);
        pngToWebp(pngPath, webpPath);
        const chk = inspectWebp(webpPath);
        results.push({ surface: s, print, pngPath, webpPath, dataUrl: `data:image/webp;base64,${fs.readFileSync(webpPath).toString('base64')}`, state: res.state, clip: res.clip, errors: res.errors, chk });
        console.log(`[cal] ${s.id} ${print}: sig=${res.state.sig} actualPrint=${res.state.print} dark=${res.state.dark} clip=${res.clip.width}x${res.clip.height}@(${res.clip.x},${res.clip.y}) det=${res.clip.detected} webp=${chk.size}B std=${chk.std} nw=${chk.nonWhiteFrac} errs=${res.errors.length}`);
      }
    }
    // Build a crisp 4x3 comparison grid screenshot at 320px tile scale!
    const sheetPage = await browser.newPage({ viewport: { width: 1120, height: 1520 }, deviceScaleFactor: 1, colorScheme: 'light' });
    const rowsHtml = CAL_SURFACES.map((s) => {
      const cols = CAL_PRINTS.map((p) => {
        const r = results.find((x) => x.surface.id === s.id && x.print === p);
        return `<div class="cell"><img src="${r.dataUrl}" width="320" height="320"><div class="meta">${p} · ${(r.chk.size / 1024).toFixed(1)} KB</div></div>`;
      }).join('');
      return `<div class="row"><div class="label">${s.label}</div><div class="cols">${cols}</div></div>`;
    }).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
      body { margin: 0; padding: 20px; background: #faf8f4; color: #1a1917; font-family: -apple-system, BlinkMacSystemFont, sans-serif; }
      h1 { margin: 0 0 12px; font-size: 20px; }
      .sub { margin: 0 0 18px; font-size: 13px; color: #5b5750; }
      .row { margin-bottom: 16px; }
      .label { font-size: 14px; font-weight: 600; margin-bottom: 6px; }
      .cols { display: grid; grid-template-columns: repeat(3, 320px); gap: 16px; }
      .cell { background: #fff; border: 1px solid #e2ddd3; border-radius: 10px; padding: 8px; text-align: center; }
      .cell img { display: block; width: 320px; height: 320px; border-radius: 6px; }
      .meta { margin-top: 4px; font-size: 12px; color: #666; }
    </style></head><body><h1>Orbiflow Poincaré Disc Calibration (320×320 WebP, q=82, marks=${opt.marks}, light theme)</h1>
    <p class="sub">Columns: scrolls vs pebbles vs chain. Rows: *237, 23∞, oo, fff.</p>${rowsHtml}</body></html>`;
    await sheetPage.setContent(html, { waitUntil: 'load' });
    const gridPath = path.join(calDir, 'calibration-grid.png');
    await sheetPage.screenshot({ path: gridPath, fullPage: true });
    console.log(`[cal] Wrote grid: ${gridPath}`);
    await sheetPage.close();
  } finally {
    await context.close();
  }
}

async function runRender(browser, origin, opt) {
  let entries = loadEntries(opt.inputs);
  if (opt.only) entries = entries.filter((e) => opt.only.has(e.id));
  if (!entries.length) {
    console.error('No entries to render.');
    process.exit(1);
  }
  fs.mkdirSync(opt.out, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-tiles-'));
  console.log(`Rendering ${entries.length} hyperbolic orbifolds with print=${opt.print}&marks=${opt.marks} (concurrency=${opt.concurrency}) -> ${opt.out}`);

  const results = [];
  let cursor = 0;

  async function worker(wid) {
    const context = await browser.newContext({ viewport: { width: VIEWPORT, height: VIEWPORT }, deviceScaleFactor: 1, colorScheme: 'light' });
    const page = await context.newPage();
    try {
      while (true) {
        const idx = cursor++;
        if (idx >= entries.length) break;
        const entry = entries[idx];
        const pngPath = path.join(tmpDir, `${entry.id}.png`);
        const webpPath = path.join(opt.out, `${entry.id}.webp`);
        try {
          const res = await renderOne(page, origin, entry, opt.print, opt.marks, opt.settle);
          fs.writeFileSync(pngPath, res.png);
          pngToWebp(pngPath, webpPath);
          if (!opt.keepPng) { try { fs.unlinkSync(pngPath); } catch {} }
          const chk = inspectWebp(webpPath);
          const item = { id: entry.id, sig: entry.sig, renderedSig: res.state.sig, actualPrint: res.state.print, chart: res.state.chart, errors: res.errors, clip: { x: res.clip.x, y: res.clip.y, w: res.clip.width, h: res.clip.height, detected: res.clip.detected }, chk };
          results.push(item);
          const status = (chk.ok && res.errors.length === 0) ? 'OK' : 'WARN';
          console.log(`[${idx + 1}/${entries.length} w${wid}] ${status} ${entry.id} (${entry.sig}) -> ${chk.size}B nw=${chk.nonWhiteFrac} std=${chk.std} print=${res.state.print} chart=${res.state.chart} errs=${res.errors.length}${chk.reason ? ' ' + chk.reason : ''}${res.errors.length ? ' ERR=' + res.errors.join('; ') : ''}`);
        } catch (err) {
          results.push({ id: entry.id, sig: entry.sig, errors: [err.message], chk: { ok: false, reason: err.message } });
          console.error(`[${idx + 1}/${entries.length} w${wid}] FAIL ${entry.id} (${entry.sig}): ${err.message}`);
        }
      }
    } finally {
      await context.close();
    }
  }

  await Promise.all(Array.from({ length: Math.min(opt.concurrency, entries.length) }, (_, i) => worker(i + 1)));
  if (!opt.keepPng) {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }

  const bad = results.filter((r) => !r.chk.ok || (r.errors && r.errors.length > 0));
  const totalBytes = results.reduce((s, r) => s + (r.chk.size || 0), 0);
  console.log(`\nDone: ${results.length - bad.length}/${results.length} OK, ${bad.length} problematic, total ${(totalBytes / 1024).toFixed(1)} KB`);
  if (bad.length) {
    console.log('Problematic entries:');
    for (const b of bad) console.log(`  - ${b.id} (${b.sig}): ${b.chk.reason || ''} ${b.errors?.join('; ') || ''}`);
    process.exitCode = 1;
  }
}

function verifyFolder(outDir) {
  const files = fs.existsSync(outDir) ? fs.readdirSync(outDir).filter((f) => f.endsWith('.webp')).sort() : [];
  let bad = 0;
  let totalBytes = 0;
  for (const f of files) {
    const p = path.join(outDir, f);
    const chk = inspectWebp(p);
    totalBytes += chk.size || 0;
    if (!chk.ok) {
      bad++;
      console.error(`FAIL ${f}: ${chk.reason}`);
    }
  }
  console.log(`Verify ${outDir}: ${files.length - bad}/${files.length} valid 320x320 non-blank WebP files, total ${(totalBytes / 1024).toFixed(1)} KB (${(totalBytes / 1024 / 1024).toFixed(2)} MB)`);
  if (bad) process.exitCode = 1;
}

const opt = parseArgs(process.argv.slice(2));
if (opt.verifyOnly) {
  verifyFolder(opt.out);
} else {
  const { server, origin } = await servePage(fs.readFileSync(DOCS_INDEX));
  const browser = await (await loadPlaywright()).chromium.launch({
    executablePath: resolveChromeBin(),
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'],
  });
  try {
    if (opt.calibrate) {
      await runCalibration(browser, origin, opt);
    } else {
      await runRender(browser, origin, opt);
      if (opt.verify) verifyFolder(opt.out);
    }
  } finally {
    await browser.close();
    server.close();
  }
}
