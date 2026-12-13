#!/usr/bin/env node
// stepped-cost.mjs — Deterministic per-frame script + GPU cost harness & software Picture Oracle.
//
// Usage:
//   node tools/perf/stepped-cost.mjs [--html <path>] [--trace <id|jets|all>]
//        [--frames 180] [--repeats 3] [--warmup <N>] [--opt key:val,...] [--q key:val,...]
//        [--gpu-stage] [--software] [--viewport 1280x960] [--dpr 2]
//        [--oracle-save <dir> | --oracle-check <dir>] [--oracle-tol 0] [--json]
//
// Runs the page on a deterministic 1/60 s virtual clock (performance.now, Date.now, rAF, timers,
// CSS animations) so every run executes the exact same frame sequence regardless of machine load.
// Never counts real skips in headless — measures true per-frame CPU script time (real wall clock)
// and GPU completion time (gl.finish() + 1px readPixels on every WebGL/WebGL2 context).
// Automatically reads window.orbiflow.perf.summary() once Stage B wires src/perf.js into page.js.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { resolveTraces } from './traces.mjs';
import { loadPlaywright, resolveChromeBin } from '../lib/playwright.mjs';
import { scrubText } from './privacy.mjs';
import { extractBuildInfo } from './soj-schema.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, '../..');
const DEFAULT_HTML = path.join(PKG_ROOT, 'docs/index.html');
const PERF_SRC = path.join(PKG_ROOT, 'src/perf.js');

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

/** Start an ephemeral-port static server serving `htmlPath` at /index.html and src/perf.js at /__perf.js. */
export function startHtmlServer(htmlPath, port = 0) {
  const absHtml = path.resolve(htmlPath);
  if (!fs.existsSync(absHtml)) {
    throw new Error(`HTML file not found: ${absHtml}`);
  }
  const baseDir = path.dirname(absHtml);
  const htmlBuf = fs.readFileSync(absHtml);
  const perfBuf = fs.existsSync(PERF_SRC) ? fs.readFileSync(PERF_SRC) : null;

  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (pathname === '/favicon.ico') {
      res.writeHead(204).end();
      return;
    }
    if (pathname === '/__perf.js' && perfBuf) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(perfBuf);
      return;
    }
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(htmlBuf);
      return;
    }
    const target = path.resolve(baseDir, pathname.replace(/^\/+/, ''));
    if (!target.startsWith(baseDir) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      res.writeHead(404).end('Not found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(target).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      resolve({
        server,
        port: server.address().port,
        close: () => new Promise((done) => {
          server.close(() => done());
          if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        }),
      });
    });
  });
}

// ---- Pure-Node PNG decoder & pixel comparator (zero external deps, 8-bit RGB/RGBA/Grayscale) ----

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/** Decode a standard 8-bit PNG buffer into { width, height, rgba: Uint8Array }. */
export function decodePng(buf) {
  const data = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (data.length < 33 || sig.some((b, i) => data[i] !== b)) {
    throw new Error('decodePng: invalid PNG signature');
  }
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idats = [];
  let off = 8;
  while (off + 8 <= data.length) {
    const len = data.readUInt32BE(off);
    const type = data.toString('ascii', off + 4, off + 8);
    const chunkStart = off + 8;
    const chunkEnd = chunkStart + len;
    if (chunkEnd + 4 > data.length) break;
    if (type === 'IHDR') {
      width = data.readUInt32BE(chunkStart);
      height = data.readUInt32BE(chunkStart + 4);
      bitDepth = data[chunkStart + 8];
      colorType = data[chunkStart + 9];
      interlace = data[chunkStart + 12];
    } else if (type === 'IDAT') {
      idats.push(data.subarray(chunkStart, chunkEnd));
    } else if (type === 'IEND') {
      break;
    }
    off = chunkEnd + 4;
  }
  if (!width || !height) throw new Error('decodePng: missing IHDR');
  if (bitDepth !== 8) throw new Error(`decodePng: unsupported bit depth ${bitDepth}`);
  if (interlace !== 0) throw new Error('decodePng: interlaced PNG not supported');

  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 ? 1 : 0;
  if (!channels) throw new Error(`decodePng: unsupported colorType ${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idats));
  const stride = width * channels;
  const expected = height * (stride + 1);
  if (raw.length < expected) {
    throw new Error(`decodePng: truncated IDAT (${raw.length} < ${expected})`);
  }

  const recon = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    const prevRow = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[srcRow + x];
      const a = x >= channels ? recon[dstRow + x - channels] : 0;
      const b = y > 0 ? recon[prevRow + x] : 0;
      const c = (x >= channels && y > 0) ? recon[prevRow + x - channels] : 0;
      let out = v;
      if (filter === 1) out = (v + a) & 0xff;
      else if (filter === 2) out = (v + b) & 0xff;
      else if (filter === 3) out = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) out = (v + paethPredictor(a, b, c)) & 0xff;
      else if (filter !== 0) throw new Error(`decodePng: unknown filter ${filter}`);
      recon[dstRow + x] = out;
    }
  }

  if (channels === 4) return { width, height, rgba: recon };
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i++, p += channels) {
    const o = i * 4;
    if (channels === 3) {
      rgba[o] = recon[p];
      rgba[o + 1] = recon[p + 1];
      rgba[o + 2] = recon[p + 2];
      rgba[o + 3] = 255;
    } else if (channels === 2) {
      rgba[o] = rgba[o + 1] = rgba[o + 2] = recon[p];
      rgba[o + 3] = recon[p + 1];
    } else {
      rgba[o] = rgba[o + 1] = rgba[o + 2] = recon[p];
      rgba[o + 3] = 255;
    }
  }
  return { width, height, rgba };
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** Compare two PNG buffers pixel-by-pixel. */
export function comparePngBuffers(savedBuf, actualBuf, { tolerance = 0 } = {}) {
  const exactBytes = Buffer.compare(savedBuf, actualBuf) === 0;
  const a = decodePng(savedBuf);
  const b = decodePng(actualBuf);
  const sha256Saved = sha256Hex(a.rgba);
  const sha256Actual = sha256Hex(b.rgba);
  if (a.width !== b.width || a.height !== b.height) {
    return {
      ok: false,
      reason: `dimension mismatch: saved ${a.width}x${a.height} vs actual ${b.width}x${b.height}`,
      exactBytes: false,
      exactPixels: false,
      width: b.width,
      height: b.height,
      savedWidth: a.width,
      savedHeight: a.height,
      totalPixels: b.width * b.height,
      diffPixels: b.width * b.height,
      diffPct: 100,
      maxChannelDiff: 255,
      meanAbsDiff: 255,
      sha256Saved,
      sha256Actual,
    };
  }
  const totalPixels = a.width * a.height;
  let maxChannelDiff = 0;
  let absSum = 0;
  let diffPixels = 0;
  let exactDiffPixels = 0;
  const ra = a.rgba;
  const rb = b.rgba;
  for (let i = 0; i < ra.length; i += 4) {
    const d0 = Math.abs(ra[i] - rb[i]);
    const d1 = Math.abs(ra[i + 1] - rb[i + 1]);
    const d2 = Math.abs(ra[i + 2] - rb[i + 2]);
    const d3 = Math.abs(ra[i + 3] - rb[i + 3]);
    const m = Math.max(d0, d1, d2, d3);
    if (m > maxChannelDiff) maxChannelDiff = m;
    if (m > 0) exactDiffPixels++;
    if (m > tolerance) diffPixels++;
    absSum += d0 + d1 + d2 + d3;
  }
  const exactPixels = exactDiffPixels === 0;
  const ok = maxChannelDiff <= tolerance;
  return {
    ok,
    reason: ok ? '' : `maxChannelDiff ${maxChannelDiff} > tolerance ${tolerance} (${diffPixels} px differ)`,
    exactBytes,
    exactPixels,
    width: b.width,
    height: b.height,
    totalPixels,
    diffPixels,
    exactDiffPixels,
    diffPct: totalPixels > 0 ? (100 * diffPixels) / totalPixels : 0,
    maxChannelDiff,
    meanAbsDiff: ra.length > 0 ? absSum / ra.length : 0,
    sha256Saved,
    sha256Actual,
  };
}

// ---- Math helpers ----

function statsOf(values) {
  if (!values || !values.length) {
    return { n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  }
  const s = values.slice().sort((a, b) => a - b);
  const n = s.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += s[i];
  const median = (n & 1) ? s[(n - 1) >> 1] : 0.5 * (s[(n >> 1) - 1] + s[n >> 1]);
  const pct = (p) => s[Math.max(0, Math.min(n - 1, Math.ceil(n * p) - 1))];
  return {
    n,
    mean: sum / n,
    p50: median,
    p95: pct(0.95),
    p99: pct(0.99),
    max: s[n - 1],
  };
}

function medianOf(values) {
  if (!values.length) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const n = s.length;
  return (n & 1) ? s[(n - 1) >> 1] : 0.5 * (s[(n >> 1) - 1] + s[n >> 1]);
}

function f2(x) {
  return Number.isFinite(x) ? x.toFixed(2) : '-';
}

// ---- Virtual 1/60 s clock & GPU sync init script (injected before page script runs) ----

function virtualClockInitScript() {
  const real = performance.now.bind(performance);
  const RawMC = window.MessageChannel;
  // Expose real wall clock so src/perf.js measures real CPU & GPU time even on the virtual clock.
  globalThis.__perfRealNow = real;

  const W = (window.__w = { real, RawMC, task: 0, tasks: 0, gls: [] });

  // Capture every WebGL / WebGL2 context created by the page for deterministic GPU completion timing.
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const c = origGetContext.call(this, kind, ...args);
    if (c && /webgl/i.test(String(kind)) && !W.gls.includes(c)) {
      W.gls.push(c);
    }
    return c;
  };

  // Time ahead.js's MessageChannel drawing tasks on the real wall clock.
  const desc = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage');
  window.MessageChannel = function () {
    const ch = new RawMC();
    const p1 = ch.port1;
    Object.defineProperty(p1, 'onmessage', {
      configurable: true,
      get() { return desc.get.call(p1); },
      set(fn) {
        if (typeof fn !== 'function') { desc.set.call(p1, fn); return; }
        desc.set.call(p1, function (e) {
          const t0 = real();
          try { return fn.call(this, e); }
          finally { W.task += real() - t0; W.tasks++; }
        });
      },
    });
    return ch;
  };

  // Deterministic virtual clock (recipe of tools/video/capture.mjs & Fable's prototype).
  let now = 0;
  let next = 1;
  let rafs = [];
  const timers = new Map();
  const anims = new Map();
  const t0 = 1796000000000;

  performance.now = () => now;
  Date.now = () => t0 + now;
  window.requestAnimationFrame = (cb) => {
    const id = next++;
    rafs.push({ id, cb });
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    rafs = rafs.filter((r) => r.id !== id);
  };
  window.setTimeout = (cb, ms, ...a) => {
    const id = next++;
    timers.set(id, { at: now + Math.max(0, Number(ms) || 0), cb, a });
    return id;
  };
  window.clearTimeout = (id) => { timers.delete(id); };
  window.setInterval = (cb, ms, ...a) => {
    const id = next++;
    const every = Math.max(1, Number(ms) || 0);
    timers.set(id, { at: now + every, cb, a, every });
    return id;
  };
  window.clearInterval = (id) => { timers.delete(id); };

  const run = (f, ...a) => {
    try { if (typeof f === 'function') f(...a); }
    catch (e) { console.error('stepped clock: ' + (e && e.message)); }
  };

  W.advance = (ms) => {
    const end = now + ms;
    for (let guard = 0; guard < 10000; guard++) {
      let id = null, t = null;
      for (const [k, v] of timers) {
        if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; }
      }
      if (!t) break;
      if (t.every) t.at += t.every; else timers.delete(id);
      now = Math.max(now, Math.min(end, t.at));
      run(t.cb, ...t.a);
    }
    now = end;
    const due = rafs;
    rafs = [];
    for (const r of due) run(r.cb, now);
    if (typeof document !== 'undefined' && typeof document.getAnimations === 'function') {
      for (const a of document.getAnimations()) {
        if (!anims.has(a)) anims.set(a, now);
        try { a.pause(); a.currentTime = now - anims.get(a); } catch { /* unholdable animation */ }
      }
    }
  };

  // One frame: scheduled input + virtual 1/60 s step + ahead.js task + GL finish/readPixels.
  const mine = new RawMC();
  let waiting = null;
  mine.port1.onmessage = () => { const w = waiting; waiting = null; if (w) w(); };
  const afterTasks = () => new Promise((r) => { waiting = r; mine.port2.postMessage(0); });
  const px = new Uint8Array(4);

  W.frame = async (before) => {
    W.task = 0;
    W.tasks = 0;
    const a = real();
    if (before) before();
    W.advance(1000 / 60);
    const inFrame = real() - a;
    await afterTasks();
    await afterTasks();
    const b = real();
    for (const gl of W.gls) {
      try {
        if (gl && !gl.isContextLost()) {
          gl.finish();
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        }
      } catch { /* context lost or readback blocked */ }
    }
    const gpu = real() - b;
    return [inFrame, W.task, gpu, W.tasks];
  };
}

function buildUrl(port, trace, { opt, q, gpuStage }) {
  const qs = [];
  if (opt) qs.push(`opt=${encodeURIComponent(opt)}`);
  if (q) qs.push(`q=${encodeURIComponent(q)}`);
  if (gpuStage) qs.push('gpuStage=1');
  const query = qs.length ? `?${qs.join('&')}` : '';
  const hash = trace.hash ? `#${trace.hash}` : '';
  return `http://127.0.0.1:${port}/index.html${query}${hash}`;
}

function parseViewport(str) {
  const m = /^(\d+)x(\d+)$/i.exec(String(str || '1280x960'));
  if (!m) throw new Error(`Invalid --viewport "${str}" (expected WxH, e.g. 1280x960)`);
  return { width: Number(m[1]), height: Number(m[2]) };
}

function resolveOracleFrames(trace, frames, overrideStr) {
  let raw = overrideStr
    ? String(overrideStr).split(',').map((s) => Math.floor(Number(s.trim()))).filter(Number.isFinite)
    : (Array.isArray(trace.oracleFrames) ? trace.oracleFrames : [0, Math.floor(frames / 2), frames - 1]);
  const uniq = new Set();
  for (const f of raw) {
    uniq.add(Math.max(0, Math.min(frames - 1, f)));
  }
  return [...uniq].sort((a, b) => a - b);
}

/** Run stepped-cost across resolved traces and return structured results. */
export async function runSteppedCost(opts = {}) {
  const htmlPath = path.resolve(opts.html || DEFAULT_HTML);
  const traces = resolveTraces(opts.trace || 'all');
  const framesOverride = opts.frames ? Math.max(1, Math.floor(Number(opts.frames))) : null;
  const repeats = Math.max(1, Math.floor(Number(opts.repeats ?? 3)));
  const warmupOverride = opts.warmup !== undefined && opts.warmup !== null ? Math.max(0, Math.floor(Number(opts.warmup))) : null;
  const optStr = opts.opt || '';
  const qStr = opts.q || '';
  const gpuStage = !!opts.gpuStage;
  const software = !!opts.software;
  const oracleSaveDir = opts.oracleSave ? path.resolve(opts.oracleSave) : null;
  const oracleCheckDir = opts.oracleCheck ? path.resolve(opts.oracleCheck) : null;
  const oracleTol = Math.max(0, Number(opts.oracleTol ?? 0));
  const oracleFramesOverride = opts.oracleFrames || null;
  const viewport = typeof opts.viewport === 'string' ? parseViewport(opts.viewport) : (opts.viewport || { width: 1280, height: 960 });
  const dpr = Number(opts.dpr || 2);
  const quiet = !!opts.quiet || !!opts.json || !!opts.compact;
  const htmlBuild = extractBuildInfo({ htmlPath });
  const loadStart = os.loadavg().map((v) => Math.round(v * 100) / 100);

  const { chromium } = await loadPlaywright();
  const chromeBin = resolveChromeBin();
  const srv = await startHtmlServer(htmlPath, 0);

  const launchArgs = software
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars', '--force-color-profile=srgb']
    : ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars', '--force-color-profile=srgb'];

  const browser = await chromium.launch({
    headless: true,
    executablePath: chromeBin,
    args: launchArgs,
  });

  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: dpr,
    colorScheme: 'light',
    reducedMotion: 'no-preference',
  });
  let telemetryPostsBlocked = 0;
  await ctx.route(/fn-telemetry\.mathornament\.workers\.dev|\/api\/ingest\b/i, (route) => {
    telemetryPostsBlocked++;
    return route.abort();
  });
  await ctx.addInitScript(virtualClockInitScript);

  const runs = [];
  const oracleResults = [];
  let oracleAllOk = true;

  try {
    if (!quiet) {
      const modeTag = software ? 'SwiftShader (software)' : 'Metal WebGL2';
      console.log(`stepped-cost: ${traces.length} trace(s), ${repeats} repeat(s) each | ${modeTag} | ${viewport.width}x${viewport.height}@${dpr}x | html=${scrubText(htmlPath)} | load1=${loadStart[0]}`);
    }

    for (const trace of traces) {
      const nFrames = framesOverride || trace.frames || 180;
      const nWarmup = warmupOverride !== null ? warmupOverride : (trace.warmup ?? 90);
      const url = buildUrl(srv.port, trace, { opt: optStr, q: qStr, gpuStage });
      const doOracle = !!(oracleSaveDir || oracleCheckDir);
      const captureFrames = doOracle ? resolveOracleFrames(trace, nFrames, oracleFramesOverride) : [];
      const captureSet = new Set(captureFrames);
      const oracleSel = trace.tab === 'surface' ? '#stage3' : '#stage2';

      for (let r = 0; r < repeats; r++) {
        const page = await ctx.newPage();
        const errs = [];
        page.on('pageerror', (e) => errs.push(String(e && e.message || e).slice(0, 160)));

        await page.goto(url, { waitUntil: 'load' });

        // Settle the page on its virtual clock and load the shared playTrace player from /__perf.js.
        const initInfo = await page.evaluate(async ({ nWarmup, traceSpec }) => {
          const W = window.__w;
          for (let i = 0; i < nWarmup; i++) await W.frame(null);
          if (!(window.orbiflow && window.orbiflow.state)) {
            return { ok: false, err: 'window.orbiflow.state missing after warmup' };
          }
          const mod = await import('/__perf.js');
          const drv = mod.createDomTraceDrivers(document);
          window.__tracePlayer = mod.playTrace(traceSpec, drv);

          // Reset in-page perf ruler if Stage B has wired window.orbiflow.perf.
          const hasPerf = !!(window.orbiflow.perf && typeof window.orbiflow.perf.summary === 'function');
          if (hasPerf && typeof window.orbiflow.perf.reset === 'function') {
            window.orbiflow.perf.reset();
          }
          return { ok: true, hasPerf };
        }, { nWarmup, traceSpec: { ...trace, frames: nFrames } });

        if (!initInfo.ok) {
          await page.close();
          const failRow = {
            id: trace.id,
            run: r + 1,
            ok: false,
            err: `${initInfo.err}${errs.length ? ` (${errs.join('; ')})` : ''}`,
          };
          runs.push(failRow);
          if (!quiet) console.log(`${trace.id.padEnd(26)} run ${r + 1} | ERROR: ${failRow.err}`);
          continue;
        }

        const wantOracleThisRun = doOracle && r === 0;
        const frameRows = [];
        const capturedPngs = new Map();

        if (!wantOracleThisRun) {
          // Fast path: execute all frames in one page.evaluate with zero Node<->Browser IPC per frame.
          const evalRes = await page.evaluate(async ({ nFrames }) => {
            const W = window.__w;
            const player = window.__tracePlayer;
            const rows = new Array(nFrames);
            for (let f = 0; f < nFrames; f++) {
              rows[f] = await W.frame(() => { player.step(f); });
            }
            return rows;
          }, { nFrames });
          for (let f = 0; f < evalRes.length; f++) frameRows.push(evalRes[f]);
        } else {
          // Chunked execution stopping ONLY on oracle capture frames so non-oracle frames stay zero-IPC.
          let cursor = 0;
          for (const targetF of captureFrames) {
            if (targetF >= cursor) {
              const chunk = await page.evaluate(async ({ from, to }) => {
                const W = window.__w;
                const player = window.__tracePlayer;
                const rows = [];
                for (let f = from; f <= to; f++) {
                  rows.push(await W.frame(() => { player.step(f); }));
                }
                return rows;
              }, { from: cursor, to: targetF });
              for (const row of chunk) frameRows.push(row);
              cursor = targetF + 1;
            }
            const png = await page.locator(oracleSel).screenshot({ type: 'png', animations: 'allow' });
            capturedPngs.set(targetF, png);
          }
          if (cursor < nFrames) {
            const tail = await page.evaluate(async ({ from, to }) => {
              const W = window.__w;
              const player = window.__tracePlayer;
              const rows = [];
              for (let f = from; f <= to; f++) {
                rows.push(await W.frame(() => { player.step(f); }));
              }
              return rows;
            }, { from: cursor, to: nFrames - 1 });
            for (const row of tail) frameRows.push(row);
          }
        }

        // Read final page state, window.orbiflow.perf.summary() (when wired), and legacy fn.times snapshot.
        const post = await page.evaluate(({ nFrames }) => {
          const W = window.__w;
          const st = window.orbiflow.state();
          const hasPerf = !!(window.orbiflow.perf && typeof window.orbiflow.perf.summary === 'function');
          const perfSummary = hasPerf ? window.orbiflow.perf.summary(nFrames) : null;
          const flags = window.orbiflow.flags && typeof window.orbiflow.flags.get === 'function' ? window.orbiflow.flags.get() : null;
          const knobs = window.orbiflow.knobs && typeof window.orbiflow.knobs.get === 'function' ? window.orbiflow.knobs.get() : null;
          const times = window.orbiflow.times ? {
            ...window.orbiflow.times,
            gl3: window.orbiflow.times.gl3 ? { ...window.orbiflow.times.gl3 } : null,
          } : null;
          return {
            gls: W.gls.length,
            moving: !!st.moving,
            play: !!(window.orbiflow.play && window.orbiflow.play()),
            print: st.print,
            chart: st.chart,
            sig: st.sig,
            dec: !!st.dec,
            hasPerf,
            perfSummary,
            flags,
            knobs,
            times,
          };
        }, { nFrames });

        await page.close();

        // Process Picture Oracle save / check
        if (wantOracleThisRun) {
          const traceOracleDir = path.join(oracleSaveDir || oracleCheckDir, trace.id);
          if (oracleSaveDir) {
            fs.mkdirSync(traceOracleDir, { recursive: true });
            const manifestFrames = [];
            for (const f of captureFrames) {
              const png = capturedPngs.get(f);
              const fname = `f${String(f).padStart(4, '0')}.png`;
              const fpath = path.join(traceOracleDir, fname);
              fs.writeFileSync(fpath, png);
              const dec = decodePng(png);
              manifestFrames.push({
                frame: f,
                file: fname,
                selector: oracleSel,
                width: dec.width,
                height: dec.height,
                pngSha256: sha256Hex(png),
                rgbaSha256: sha256Hex(dec.rgba),
              });
            }
            fs.writeFileSync(path.join(traceOracleDir, 'manifest.json'), JSON.stringify({
              schema: 'orbiflow-picture-oracle/v1',
              traceId: trace.id,
              hash: trace.hash,
              selector: oracleSel,
              software,
              viewport,
              dpr,
              frames: nFrames,
              warmup: nWarmup,
              captures: manifestFrames,
            }, null, 2));
            oracleResults.push({
              mode: 'save',
              traceId: trace.id,
              ok: true,
              dir: traceOracleDir,
              captures: manifestFrames,
            });
          } else if (oracleCheckDir) {
            const frameChecks = [];
            let traceOk = true;
            for (const f of captureFrames) {
              const png = capturedPngs.get(f);
              const fname = `f${String(f).padStart(4, '0')}.png`;
              const savedPath = path.join(traceOracleDir, fname);
              if (!fs.existsSync(savedPath)) {
                traceOk = false;
                frameChecks.push({ frame: f, file: fname, ok: false, reason: `missing saved oracle ${savedPath}` });
                continue;
              }
              const savedBuf = fs.readFileSync(savedPath);
              const cmp = comparePngBuffers(savedBuf, png, { tolerance: oracleTol });
              if (!cmp.ok) traceOk = false;
              frameChecks.push({ frame: f, file: fname, ...cmp });
            }
            if (!traceOk) oracleAllOk = false;
            oracleResults.push({
              mode: 'check',
              traceId: trace.id,
              ok: traceOk,
              tolerance: oracleTol,
              dir: traceOracleDir,
              captures: frameChecks,
            });
          }
        }

        const inF = frameRows.map((x) => x[0]);
        const task = frameRows.map((x) => x[1]);
        const gpu = frameRows.map((x) => x[2]);
        const script = frameRows.map((x) => x[0] + x[1]);

        const scriptStats = statsOf(script);
        const inFrameStats = statsOf(inF);
        const taskStats = statsOf(task);
        const gpuStats = statsOf(gpu);

        const row = {
          id: trace.id,
          priority: trace.priority,
          group: trace.group,
          label: trace.label,
          run: r + 1,
          ok: errs.length === 0,
          frames: nFrames,
          warmup: nWarmup,
          script: scriptStats,
          inFrame: inFrameStats,
          task: taskStats,
          gpu: gpuStats,
          // Convenience flat fields for downstream tables/ledgers
          scriptMean: scriptStats.mean,
          scriptP50: scriptStats.p50,
          scriptP95: scriptStats.p95,
          scriptP99: scriptStats.p99,
          scriptMax: scriptStats.max,
          gpuMean: gpuStats.mean,
          gpuP50: gpuStats.p50,
          gpuP95: gpuStats.p95,
          gpuP99: gpuStats.p99,
          gpuMax: gpuStats.max,
          gls: post.gls,
          sig: post.sig,
          print: post.print,
          chart: post.chart,
          moving: post.moving,
          play: post.play,
          errs: errs.length,
          errors: errs,
          hasPerf: post.hasPerf,
          perf: post.perfSummary,
          stages: post.perfSummary ? post.perfSummary.stages : null,
          flags: post.flags,
          knobs: post.knobs,
          times: post.times,
        };
        runs.push(row);

        if (!quiet) {
          console.log(
            `${trace.id.padEnd(26)} run ${r + 1}`
            + ` | script: p50 ${f2(row.scriptP50).padStart(6)} p95 ${f2(row.scriptP95).padStart(6)} p99 ${f2(row.scriptP99).padStart(6)} mean ${f2(row.scriptMean).padStart(6)} max ${f2(row.scriptMax).padStart(6)}`
            + ` | gpu: p50 ${f2(row.gpuP50).padStart(6)} p95 ${f2(row.gpuP95).padStart(6)} p99 ${f2(row.gpuP99).padStart(6)} mean ${f2(row.gpuMean).padStart(6)} max ${f2(row.gpuMax).padStart(6)}`
            + ` | ${row.gls} GL${row.errs ? `, ${row.errs} err` : ''}${row.hasPerf ? ', perf' : ''}`,
          );
        }
      }
    }
  } finally {
    await browser.close();
    await srv.close();
  }

  // Per-trace aggregate summary across repeats (medians of repeat metrics)
  const summaries = [];
  for (const trace of traces) {
    const groupRuns = runs.filter((r) => r.id === trace.id && !r.err);
    if (!groupRuns.length) continue;
    const stageNames = new Set();
    for (const r of groupRuns) {
      if (r.stages) for (const k of Object.keys(r.stages)) stageNames.add(k);
    }
    const stages = {};
    for (const name of stageNames) {
      const vals = groupRuns.map((r) => r.stages && r.stages[name]).filter(Boolean);
      stages[name] = {
        mean: medianOf(vals.map((v) => v.mean)),
        p50: medianOf(vals.map((v) => v.p50)),
        p95: medianOf(vals.map((v) => v.p95)),
        p99: medianOf(vals.map((v) => v.p99)),
        max: medianOf(vals.map((v) => v.max)),
      };
    }
    summaries.push({
      id: trace.id,
      priority: trace.priority,
      group: trace.group,
      label: trace.label,
      repeats: groupRuns.length,
      frames: groupRuns[0].frames,
      scriptMean: medianOf(groupRuns.map((r) => r.scriptMean)),
      scriptP50: medianOf(groupRuns.map((r) => r.scriptP50)),
      scriptP95: medianOf(groupRuns.map((r) => r.scriptP95)),
      scriptP99: medianOf(groupRuns.map((r) => r.scriptP99)),
      scriptMax: medianOf(groupRuns.map((r) => r.scriptMax)),
      gpuMean: medianOf(groupRuns.map((r) => r.gpuMean)),
      gpuP50: medianOf(groupRuns.map((r) => r.gpuP50)),
      gpuP95: medianOf(groupRuns.map((r) => r.gpuP95)),
      gpuP99: medianOf(groupRuns.map((r) => r.gpuP99)),
      gpuMax: medianOf(groupRuns.map((r) => r.gpuMax)),
      gls: groupRuns[0].gls,
      errs: groupRuns.reduce((s, r) => s + (r.errs || 0), 0),
      stages: stageNames.size ? stages : null,
    });
  }

  if (!quiet && oracleResults.length) {
    console.log('\nPicture Oracle:');
    for (const o of oracleResults) {
      if (o.mode === 'save') {
        console.log(`  SAVE  ${o.traceId.padEnd(26)} ${o.captures.length} frame(s) -> ${o.dir}`);
      } else {
        const worst = o.captures.reduce((m, c) => Math.max(m, c.maxChannelDiff ?? 255), 0);
        const exact = o.captures.every((c) => c.exactPixels);
        console.log(
          `  ${o.ok ? 'PASS' : 'FAIL'}  ${o.traceId.padEnd(26)}`
          + ` exactPixels=${exact} maxChannelDiff=${worst} tol=${o.tolerance}`
          + ` (${o.captures.map((c) => `f${c.frame}:${c.ok ? (c.exactPixels ? '0' : `d=${c.maxChannelDiff}`) : 'FAIL'}`).join(', ')})`,
        );
      }
    }
  }

  const loadEnd = os.loadavg().map((v) => Math.round(v * 100) / 100);
  const cores = (os.cpus() || []).length || 1;
  return {
    schema: 'orbiflow-stepped-cost/v1',
    ok: oracleAllOk && runs.every((r) => r.ok !== false),
    meta: {
      buildId: htmlBuild.buildId || null,
      html: opts.rawHost ? htmlPath : path.basename(htmlPath),
      traceSpec: opts.trace || 'all',
      frames: framesOverride,
      repeats,
      opt: optStr || null,
      q: qStr || null,
      gpuStage,
      software,
      viewport,
      dpr,
      telemetryPostsBlocked,
      loadAvgStart: loadStart,
      loadAvgEnd: loadEnd,
      cpuCores: cores,
      hostContentious: Math.max(loadStart[0], loadEnd[0]) > cores * 2,
      host: opts.rawHost ? os.hostname() : 'local',
      platform: process.platform,
      arch: process.arch,
      node: process.version,
      timestamp: new Date().toISOString(),
    },
    runs,
    summaries,
    oracle: oracleResults,
  };
}

function parseCliArgs(argv) {
  const opts = {
    html: DEFAULT_HTML,
    trace: 'all',
    frames: null,
    repeats: 3,
    warmup: null,
    opt: '',
    q: '',
    gpuStage: false,
    software: false,
    oracleSave: null,
    oracleCheck: null,
    oracleTol: 0,
    oracleFrames: null,
    viewport: '1280x960',
    dpr: 2,
    out: null,
    compact: false,
    rawHost: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { opts.help = true; continue; }
    if (a === '--gpu-stage') { opts.gpuStage = true; continue; }
    if (a === '--software') { opts.software = true; continue; }
    if (a === '--json') { opts.json = true; continue; }
    if (a === '--compact') { opts.compact = true; continue; }
    if (a === '--raw-host') { opts.rawHost = true; continue; }
    const next = argv[i + 1];
    if (a === '--html') { opts.html = next; i++; }
    else if (a === '--trace') { opts.trace = next; i++; }
    else if (a === '--frames') { opts.frames = Number(next); i++; }
    else if (a === '--repeats') { opts.repeats = Number(next); i++; }
    else if (a === '--warmup') { opts.warmup = Number(next); i++; }
    else if (a === '--opt') { opts.opt = next || ''; i++; }
    else if (a === '--q') { opts.q = next || ''; i++; }
    else if (a === '--oracle-save') { opts.oracleSave = next; i++; }
    else if (a === '--oracle-check') { opts.oracleCheck = next; i++; }
    else if (a === '--oracle-tol') { opts.oracleTol = Number(next); i++; }
    else if (a === '--oracle-frames') { opts.oracleFrames = next; i++; }
    else if (a === '--viewport') { opts.viewport = next; i++; }
    else if (a === '--dpr') { opts.dpr = Number(next); i++; }
    else if (a === '--out') { opts.out = next; i++; }
    else throw new Error(`Unknown option: ${a}`);
  }
  return opts;
}

const isMain = (() => {
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      'Usage: node tools/perf/stepped-cost.mjs [--html <path>] [--trace <id|core|jets|all>]\n'
      + '       [--frames 180] [--repeats 3] [--warmup 90] [--opt key:val,...] [--q key:val,...]\n'
      + '       [--gpu-stage] [--software] [--viewport 1280x960] [--dpr 2]\n'
      + '       [--oracle-save <dir> | --oracle-check <dir>] [--oracle-tol 0] [--out <file>] [--compact | --json]',
    );
    process.exit(0);
  }
  const report = await runSteppedCost(opts);
  if (opts.out) {
    const absOut = path.resolve(opts.out);
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    fs.writeFileSync(absOut, JSON.stringify(report, null, 2));
    if (!opts.json && !opts.compact) console.log(`Wrote JSON report to ${opts.out}`);
  }
  if (opts.compact) {
    const topGpu = (report.summaries || [])
      .slice()
      .sort((a, b) => (b.gpuP95 || 0) - (a.gpuP95 || 0))
      .slice(0, 8)
      .map((s) => ({ id: s.id, scrP95: Number(s.scriptP95.toFixed(2)), gpuP50: Number(s.gpuP50.toFixed(2)), gpuP95: Number(s.gpuP95.toFixed(2)), errs: s.errs }));
    console.log(JSON.stringify({
      ok: report.ok,
      buildId: report.meta.buildId,
      traceSpec: report.meta.traceSpec,
      cases: report.summaries.length,
      loadAvgStart: report.meta.loadAvgStart,
      loadAvgEnd: report.meta.loadAvgEnd,
      hostContentious: report.meta.hostContentious,
      telemetryPostsBlocked: report.meta.telemetryPostsBlocked,
      maxScriptP95Ms: Math.max(0, ...report.summaries.map((s) => Number(s.scriptP95.toFixed(2)))),
      maxGpuP95Ms: Math.max(0, ...report.summaries.map((s) => Number(s.gpuP95.toFixed(2)))),
      overBudgetGpu: report.summaries.filter((s) => s.gpuP95 > 16.67).length,
      topGpu,
      out: opts.out || null,
    }));
  } else if (opts.json) {
    console.log(JSON.stringify(report));
  }
  process.exit(report.ok ? 0 : 1);
}
