#!/usr/bin/env node
// bench-safari.mjs — Real Mac Safari (WebKit + Metal WebGL2) benchmark runner via W3C WebDriver
// (`/usr/bin/safaridriver` on an ephemeral port — zero npm deps, pure Node fetch + child_process).
//
// Serves a built HTML bundle on an ephemeral localhost HTTP port, launches real Mac Safari at a
// fixed viewport (1280x960 or --mobile 390x844), and executes canonical frame-indexed traces from
// tools/perf/traces.mjs in either:
//   - real-time mode (default): paces trace inputs at 60 Hz on Safari's real display clock and
//     captures `window.orbiflow.sync.get()` (skips, handoverMs, clockHz, paceHz, every, by) +
//     `window.orbiflow.perf.summary()` (per-stage script ms, fboPasses, cones, blurPasses, tilesRebuilt);
//   - --stepped mode: installs a deterministic 1/60 s virtual clock before page scripts run and
//     enables `?gpuFrame=1` end-of-frame GPU timing (safe for Apple TBDR — never per-stage gl.finish()).
//
// Usage:
//   node tools/perf/bench-safari.mjs [--html docs/index.html] [--trace core|jets|all|<id,...>]
//        [--stepped] [--gpu-frame] [--no-gpu] [--opt k:v,...] [--q k:v,...]
//        [--frames 180] [--warmup 90] [--repeats 1]
//        [--viewport 1280x960 | --mobile [390x844]] [--json] [--out <file>]

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TRACES, TRACE_BY_ID, resolveTraces } from './traces.mjs';
import { paneReadyScript, pictureFault } from '../lib/pane-ready.mjs';
import { assertIosDeviceReady } from './bench-ios.mjs';
import { maskIdentifier, scrubText } from './privacy.mjs';
import { extractBuildInfo } from './soj-schema.mjs';
import { sourceAt } from '../lib/serve.mjs';

export const DEFAULT_SAFARI_SESSION_TIMEOUT_MS = 15000;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, '../..');
const DEFAULT_HTML = path.join(PKG_ROOT, 'docs/index.html');

function detectLanIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(ifaces)) {
    for (const info of list || []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;
      const prio = /^en0$/.test(name) ? 0
        : /^en\d+$/.test(name) ? 1
        : info.address.startsWith('192.168.') || info.address.startsWith('10.') ? 2
        : info.address.startsWith('100.') ? 3 : 4;
      candidates.push({ address: info.address, prio });
    }
  }
  candidates.sort((a, b) => a.prio - b.prio);
  return candidates.length ? candidates[0].address : '127.0.0.1';
}

export const SAFARI_CORE_TRACE_IDS = [
  'jets-3333-play',
  'jets-o33-play',
  'jets-2222-play',
  'jets-2star2-play',
  'jets-star432-flicks',
  'jets-23i-play',
  'jets-3333-slider-len',
  'jets-3333-slider-tw',
  'jets-333star-pan',
  'jets-22star-inf-uhp',
  'jets-star23inf-disc',
  'jets-star225-sphere',
  'twist-slider-3333',
  'play-22222-weave',
  'uhp-23i-chain-play',
  'disc-2222-commas-pan',
  'disc-3333-pebbles-pan',
  'disc-3333-ripples-pan',
  'disc-3333-kagome-pan',
  'len-3333-short',
];

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '-');

function medianOf(values) {
  const clean = values.filter((v) => Number.isFinite(v));
  if (!clean.length) return 0;
  clean.sort((a, b) => a - b);
  const n = clean.length;
  return (n & 1) ? clean[(n - 1) >> 1] : 0.5 * (clean[(n >> 1) - 1] + clean[n >> 1]);
}

function statsOf(values) {
  const clean = (values || []).filter((v) => Number.isFinite(v));
  if (!clean.length) return { n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  clean.sort((a, b) => a - b);
  const n = clean.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += clean[i];
  const pct = (p) => clean[Math.max(0, Math.min(n - 1, Math.ceil(n * p) - 1))];
  return {
    n,
    mean: sum / n,
    p50: (n & 1) ? clean[(n - 1) >> 1] : 0.5 * (clean[(n >> 1) - 1] + clean[n >> 1]),
    p95: pct(0.95),
    p99: pct(0.99),
    max: clean[n - 1],
  };
}

function parseViewport(str) {
  const m = /^(\d+)x(\d+)$/i.exec(String(str || '1280x960'));
  if (!m) throw new Error(`Invalid viewport "${str}" (expected WxH, e.g. 1280x960 or 390x844)`);
  return { width: Number(m[1]), height: Number(m[2]) };
}

export function resolveSafariTraces(spec = 'core') {
  if (!spec) spec = 'core';
  const tokens = String(spec).split(',').map((s) => s.trim()).filter(Boolean);
  const seen = new Set();
  const out = [];
  const add = (t) => {
    if (t && !seen.has(t.id)) {
      seen.add(t.id);
      out.push(t);
    }
  };
  for (const tok of tokens) {
    if (tok === 'core') {
      for (const id of SAFARI_CORE_TRACE_IDS) {
        const t = TRACE_BY_ID.get(id);
        if (t) add(t);
      }
    } else {
      for (const t of resolveTraces(tok)) add(t);
    }
  }
  return out;
}

function resolveSafariDriverBin(explicit) {
  const candidates = [
    explicit,
    process.env.SAFARIDRIVER_BIN,
    '/usr/bin/safaridriver',
    '/System/Cryptexes/App/usr/bin/safaridriver',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return 'safaridriver';
}

function allocateFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

// ---- Pre-page init script injected into <head> before page JS executes ----

export function buildSafariInitScript({ stepped }) {
  return `// bench-safari pre-page init (injected at start of <head>)
${paneReadyScript}(() => {
  const real = performance.now.bind(performance);
  globalThis.__perfRealNow = real;

  const errs = [];
  const gls = [];
  window.__safariErrors = errs;
  window.__safariGls = gls;

  const pushErr = (msg) => {
    const clean = String(msg || 'error').replace(/\\s+/g, ' ').trim().slice(0, 260);
    if (clean && !errs.includes(clean)) errs.push(clean);
  };

  window.addEventListener('error', (e) => {
    pushErr('error: ' + String((e && e.message) || e));
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e && e.reason;
    pushErr('rejection: ' + String((r && r.message) || r || 'unhandledrejection'));
  });
  const origConsoleError = console.error.bind(console);
  console.error = function (...args) {
    try {
      const msg = args.map((a) => (typeof a === 'string' ? a : (a && a.message) ? a.message : String(a))).join(' ');
      if (msg) pushErr('console.error: ' + msg);
    } catch {}
    return origConsoleError(...args);
  };
  const origConsoleWarn = console.warn ? console.warn.bind(console) : null;
  if (origConsoleWarn) {
    console.warn = function (...args) {
      try {
        const msg = args.map((a) => (typeof a === 'string' ? a : (a && a.message) ? a.message : String(a))).join(' ');
        if (msg && /link failed|compile.*error|shader.*error|webgl.*error|INVALID_/i.test(msg)) {
          pushErr('console.warn: ' + msg);
        }
      } catch {}
      return origConsoleWarn(...args);
    };
  }

  // Track every WebGL / WebGL2 context created by the page for renderer info, GL error checks, and cleanup
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const c = origGetContext.call(this, kind, ...args);
    if (c && /webgl/i.test(String(kind)) && !gls.includes(c)) {
      gls.push(c);
    }
    return c;
  };
  for (const Ctor of [typeof WebGL2RenderingContext !== 'undefined' ? WebGL2RenderingContext : null, typeof WebGLRenderingContext !== 'undefined' ? WebGLRenderingContext : null]) {
    if (!Ctor || !Ctor.prototype) continue;
    const origGetSP = Ctor.prototype.getShaderParameter;
    if (typeof origGetSP === 'function') {
      Ctor.prototype.getShaderParameter = function (shader, pname) {
        const val = origGetSP.call(this, shader, pname);
        if (pname === this.COMPILE_STATUS && val === false) {
          let info = '';
          try { info = this.getShaderInfoLog(shader) || ''; } catch {}
          pushErr('WebGL shader compile failed: ' + (info || 'COMPILE_STATUS=false'));
        }
        return val;
      };
    }
    const origGetPP = Ctor.prototype.getProgramParameter;
    if (typeof origGetPP === 'function') {
      Ctor.prototype.getProgramParameter = function (prog, pname) {
        const val = origGetPP.call(this, prog, pname);
        if (pname === this.LINK_STATUS && val === false) {
          let info = '';
          try { info = this.getProgramInfoLog(prog) || ''; } catch {}
          pushErr('WebGL program link failed: ' + (info || 'LINK_STATUS=false'));
        }
        return val;
      };
    }
  }

  if (!${stepped ? 'true' : 'false'}) return;

  // Deterministic 1/60 s virtual clock for --stepped mode (mirrors tools/perf/stepped-cost.mjs)
  const RawMC = window.MessageChannel;
  const later = window.setTimeout.bind(window);
  const W = (window.__w = { real, RawMC, task: 0, tasks: 0, gls, breathe: (ms) => new Promise((r) => { later(r, ms); }) });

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
    catch (e) { errs.push('stepped clock: ' + String(e && e.message || e).slice(0, 200)); }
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
        try { a.pause(); a.currentTime = now - anims.get(a); } catch {}
      }
    }
  };

  const mine = new RawMC();
  let waiting = null;
  mine.port1.onmessage = () => { const w = waiting; waiting = null; if (w) w(); };
  const afterTasks = () => new Promise((r) => { waiting = r; mine.port2.postMessage(0); });
  const px = new Uint8Array(4);

  W.frame = async (before, { externalGpuSync = false } = {}) => {
    W.task = 0;
    W.tasks = 0;
    const a = real();
    if (before) before();
    W.advance(1000 / 60);
    const inFrame = real() - a;
    await afterTasks();
    await afterTasks();
    let gpu = 0;
    if (externalGpuSync) {
      const b = real();
      for (const gl of W.gls) {
        try {
          if (gl && !gl.isContextLost()) {
            gl.finish();
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          }
        } catch {}
      }
      gpu = real() - b;
    }
    return [inFrame, W.task, gpu, W.tasks];
  };
})();
`;
}

/** Ephemeral HTTP server injecting `/__safari_init.js` into `<head>` before page scripts run. */
function startSafariHtmlServer(htmlPath, { stepped, bindHost = '127.0.0.1' }) {
  const absHtml = path.resolve(htmlPath);
  if (!fs.existsSync(absHtml)) {
    throw new Error(`HTML file not found: ${absHtml}`);
  }
  const baseDir = path.dirname(absHtml);
  const rawHtml = fs.readFileSync(absHtml, 'utf8');
  const initJs = buildSafariInitScript({ stepped });

  const injectTag = '<script src="/__safari_init.js"></script>\n';
  const injectedHtml = /<head[^>]*>/i.test(rawHtml)
    ? rawHtml.replace(/<head([^>]*)>/i, `<head$1>\n${injectTag}`)
    : `${injectTag}${rawHtml}`;

  // Send COOP/COEP/CORP headers on 127.0.0.1 (a Secure Context) so Safari enables
  // crossOriginIsolated=true and upgrades performance.now() from 1.0 ms quantization to sub-ms precision.
  const coiHeaders = {
    'Cache-Control': 'no-store',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };

  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (pathname === '/favicon.ico') {
      res.writeHead(204).end();
      return;
    }
    if (pathname === '/__safari_init.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', ...coiHeaders });
      res.end(initJs);
      return;
    }
    const source = sourceAt(pathname);
    if (source) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', ...coiHeaders });
      res.end(source);
      return;
    }
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...coiHeaders });
      res.end(injectedHtml);
      return;
    }
    const target = path.resolve(baseDir, pathname.replace(/^\/+/, ''));
    if (!target.startsWith(baseDir) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      res.writeHead(404).end('Not found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream', ...coiHeaders });
    fs.createReadStream(target).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, bindHost, () => {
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

// ---- Minimal W3C WebDriver client for `/usr/bin/safaridriver` (zero external deps) ----

class SafariDriverClient {
  constructor(binPath, { iosUdid = null, sessionTimeoutMs = DEFAULT_SAFARI_SESSION_TIMEOUT_MS } = {}) {
    this.binPath = binPath;
    this.iosUdid = iosUdid;
    this.sessionTimeoutMs = Math.max(1000, Number(sessionTimeoutMs) || DEFAULT_SAFARI_SESSION_TIMEOUT_MS);
    this.port = 0;
    this.proc = null;
    this.sessionId = null;
    this.capabilities = null;
    this.stderr = '';
  }

  get baseUrl() {
    return `http://127.0.0.1:${this.port}`;
  }

  async start() {
    this.port = await allocateFreePort();
    this.proc = spawn(this.binPath, ['-p', String(this.port)], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.proc.stderr.on('data', (chunk) => { this.stderr += chunk.toString('utf8'); });

    const deadline = Date.now() + 8000;
    let ready = false;
    while (Date.now() < deadline) {
      if (this.proc.exitCode !== null) {
        throw new Error(`safaridriver exited prematurely (code ${this.proc.exitCode}): ${this.stderr.trim()}`);
      }
      try {
        const res = await fetch(`${this.baseUrl}/status`);
        if (res.ok) {
          const j = await res.json();
          if (j && j.value && j.value.ready) { ready = true; break; }
        }
      } catch {}
      await sleep(120);
    }
    if (!ready) {
      await this.close();
      throw new Error(`safaridriver did not become ready on port ${this.port}: ${this.stderr.trim()}`);
    }

    const alwaysMatch = { browserName: 'safari' };
    if (this.iosUdid) {
      alwaysMatch.platformName = 'iOS';
      alwaysMatch['safari:deviceUDID'] = this.iosUdid;
    }
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const sessionTimer = ctl ? setTimeout(() => ctl.abort(), this.sessionTimeoutMs) : null;
    let res;
    try {
      res = await fetch(`${this.baseUrl}/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          capabilities: { alwaysMatch },
        }),
        ...(ctl ? { signal: ctl.signal } : {}),
      });
    } catch (err) {
      await this.close();
      if (err && err.name === 'AbortError') {
        throw new Error(
          `Timed out creating Safari WebDriver session after ${this.sessionTimeoutMs} ms`
          + (this.iosUdid
            ? ' (verify iOS device is USB-connected, unlocked, and Web Inspector/Remote Automation is enabled)'
            : ' (verify Safari -> Settings -> Developer -> "Allow remote automation" and active GUI display session)'),
        );
      }
      throw err;
    } finally {
      if (sessionTimer) clearTimeout(sessionTimer);
    }
    const text = await res.text();
    let j;
    try { j = JSON.parse(text); } catch { j = null; }
    if (!res.ok || !j || !j.value || !j.value.sessionId) {
      const msg = (j && j.value && j.value.message) || text || `HTTP ${res.status}`;
      await this.close();
      if (/Allow remote automation/i.test(msg)) {
        throw new Error(
          `Safari remote automation is not enabled: ${msg}\n`
          + 'Enable Safari → Settings → Developer → "Allow remote automation" (or run `safaridriver --enable`).',
        );
      }
      throw new Error(`Failed to create Safari WebDriver session: ${msg}`);
    }
    this.sessionId = j.value.sessionId;
    this.capabilities = j.value.capabilities || {};

    // Generous script timeout for 180-frame stepped/real-time traces
    await this.req('POST', '/timeouts', { script: 180000, pageLoad: 60000, implicit: 0 });
  }

  async req(method, endpoint, body = undefined) {
    if (!this.sessionId) throw new Error('Safari WebDriver session not started');
    const url = `${this.baseUrl}/session/${this.sessionId}${endpoint}`;
    const opts = { method, headers: {} };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    const text = await res.text();
    let j;
    try { j = JSON.parse(text); } catch { j = null; }
    if (!res.ok) {
      const errMsg = (j && j.value && (j.value.message || j.value.error)) || text || `HTTP ${res.status}`;
      throw new Error(`WebDriver ${method} ${endpoint} failed: ${errMsg}`);
    }
    return j ? j.value : null;
  }

  async navigate(url) {
    return this.req('POST', '/url', { url });
  }

  async setWindowRect(rect) {
    return this.req('POST', '/window/rect', rect);
  }

  async getWindowRect() {
    return this.req('GET', '/window/rect');
  }

  async execSync(script, args = []) {
    return this.req('POST', '/execute/sync', { script, args });
  }

  async execAsync(script, args = []) {
    return this.req('POST', '/execute/async', { script, args });
  }

  /** Set inner viewport size accurately by measuring and compensating for Safari window chrome. */
  async setViewport(width, height) {
    if (!this.iosUdid && this.capabilities?.setWindowRect !== false) {
      await this.setWindowRect({ x: 24, y: 24, width, height: height + 88 });
      const dims = await this.execSync(
        'return { iw: window.innerWidth, ih: window.innerHeight, ow: window.outerWidth, oh: window.outerHeight };',
      );
      if (dims && dims.iw > 0 && dims.ih > 0) {
        const dx = Math.max(0, dims.ow - dims.iw);
        const dy = Math.max(0, dims.oh - dims.ih);
        await this.setWindowRect({ x: 24, y: 24, width: width + dx, height: height + dy });
      }
    }
    const actual = await this.execSync(
      'return { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio, crossOriginIsolated: !!window.crossOriginIsolated, ua: navigator.userAgent };',
    );
    return actual;
  }

  async close() {
    if (this.sessionId) {
      const sid = this.sessionId;
      this.sessionId = null;
      try {
        await fetch(`${this.baseUrl}/session/${sid}`, { method: 'DELETE' });
      } catch {}
    }
    if (this.proc) {
      const p = this.proc;
      this.proc = null;
      try { p.kill('SIGTERM'); } catch {}
      await Promise.race([
        new Promise((r) => p.once('exit', r)),
        sleep(1500).then(() => { try { p.kill('SIGKILL'); } catch {} }),
      ]);
    }
  }
}

// A disposable WebDriver session for the frame strip. The only page it
// can load is the dedicated server in display-check.mjs on this machine.
export async function openSafariStrip({ width, height, origin, title }) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('Expected a local test server');
  const driver = new SafariDriverClient(resolveSafariDriverBin());
  const evaluate = (fn, arg) => driver.execSync(`return (${fn})(arguments[0]);`, [arg ?? null]);
  try {
    await driver.start();
    return {
      async goto(url) {
        if (new URL(url).origin !== origin) throw new Error('Refusing a nonlocal test URL');
        await driver.navigate(url);
        const viewport = await driver.setViewport(width, height);
        const ready = await evaluate(title => {
          if (!navigator.webdriver || !window.orbiflow || !window.__orbiflowStrip) return false;
          window.orbiflow.skipLog.setPaused(true);
          document.title = title;
          return window.orbiflow.skipLog.getEndpoint() === '';
        }, title);
        if (!ready) throw new Error('Safari needs an isolated local session with reporting off');
        console.log('Safari viewport', viewport.width, viewport.height, viewport.dpr);
      },
      async waitForFunction(fn, unused, { timeout }) {
        const deadline = Date.now() + timeout;
        while (Date.now() < deadline) {
          if (await evaluate(fn)) return;
          await sleep(150);
        }
        throw new Error('Safari did not start playback');
      },
      evaluate,
      close: () => driver.close(),
    };
  } catch (error) {
    await driver.close();
    throw error;
  }
}

// ---- In-page trace runners (executed inside Safari via execute/async returning JSON string) ----

const STEPPED_TRACE_SCRIPT = `
const [cfg, done] = arguments;
(async () => {
  const finish = (obj) => {
    try { done(JSON.stringify(obj)); }
    catch (e) { done(JSON.stringify({ ok: false, err: 'serialize: ' + String(e && e.message || e) })); }
  };
  try {
    const W = window.__w;
    if (!W || typeof W.frame !== 'function') {
      return finish({ ok: false, err: 'stepped virtual clock window.__w missing' });
    }
    const nWarmup = cfg.nWarmup;
    const nFrames = cfg.nFrames;
    const traceSpec = cfg.traceSpec;
    const wantGpu = !!cfg.gpuFrame;

    // Warmup frames on virtual 1/60 s clock (skip GPU sync during warmup for speed)
    // (once the pane has its picture: its programs are made in the card's time, and this clock is through before they are there)
    const { lacks } = await window.__untilPictured({ frame: () => W.frame(null, { externalGpuSync: false }), breathe: W.breathe, real: W.real });
    for (let i = 0; i < nWarmup; i++) await W.frame(null, { externalGpuSync: false });

    if (!(window.orbiflow && window.orbiflow.state)) {
      return finish({ ok: false, err: 'window.orbiflow.state missing after warmup' });
    }

    let playTraceFn = window.orbiflow.perf && window.orbiflow.perf.playTrace;
    let createDriversFn = window.orbiflow.perf && window.orbiflow.perf.createDomTraceDrivers;
    if (typeof playTraceFn !== 'function' || typeof createDriversFn !== 'function') {
      const mod = await import('/__src/perf.js');
      playTraceFn = mod.playTrace;
      createDriversFn = mod.createDomTraceDrivers;
    }

    const drv = createDriversFn(document);
    const player = playTraceFn(traceSpec, drv);

    const hasPerf = !!(window.orbiflow.perf && typeof window.orbiflow.perf.summary === 'function');
    if (window.orbiflow.skipLog && typeof window.orbiflow.skipLog.setPaused === 'function') {
      window.orbiflow.skipLog.setPaused(true);
    }
    if (hasPerf && typeof window.orbiflow.perf.reset === 'function') {
      window.orbiflow.perf.reset();
    }
    if (window.orbiflow.sync && typeof window.orbiflow.sync.reset === 'function') {
      window.orbiflow.sync.reset();
    }
    if (window.orbiflow.fidelity && typeof window.orbiflow.fidelity.reset === 'function') {
      window.orbiflow.fidelity.reset();
    }
    if (window.orbiflow.skipLog && typeof window.orbiflow.skipLog.flush === 'function') {
      try { window.orbiflow.skipLog.flush('manual'); } catch {}
    }
    if (window.orbiflow.proto && typeof window.orbiflow.proto.reset === 'function') {
      window.orbiflow.proto.reset();
    }

    // If perf.js already executes ?gpuFrame=1 inside endFrame(), do NOT double-sync externally.
    const perfDoesGpu = !!(hasPerf && window.orbiflow.perf.config && window.orbiflow.perf.config().gpuFrame);
    const externalGpuSync = wantGpu && !perfDoesGpu;

    const rows = new Array(nFrames);
    for (let f = 0; f < nFrames; f++) {
      rows[f] = await W.frame(() => { player.step(f); }, { externalGpuSync });
    }

    const glErrors = [];
    let gpuRenderer = '';
    for (let i = 0; i < W.gls.length; i++) {
      const gl = W.gls[i];
      try {
        if (gl && !gl.isContextLost()) {
          if (!gpuRenderer) {
            const dbg = gl.getExtension('WEBGL_debug_renderer_info');
            gpuRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : String(gl.getParameter(gl.RENDERER) || '');
          }
          const err = gl.getError();
          if (err && err !== gl.NO_ERROR) glErrors.push({ ctx: i, code: err });
        }
      } catch {}
    }

    const st = window.orbiflow.state();
    const perfSummary = hasPerf ? window.orbiflow.perf.summary(nFrames) : null;
    const sync = (window.orbiflow.sync && typeof window.orbiflow.sync.get === 'function') ? window.orbiflow.sync.get() : null;
    const fid = (window.orbiflow.fidelity && typeof window.orbiflow.fidelity.get === 'function') ? window.orbiflow.fidelity.get() : null;
    const ep = (window.orbiflow.skipLog && typeof window.orbiflow.skipLog.flush === 'function') ? (() => { try { return window.orbiflow.skipLog.flush('manual'); } catch { return null; } })() : null;
    const discGm = (window.orbiflow.disc && typeof window.orbiflow.disc.getGpuMetrics === 'function') ? (() => { try { return window.orbiflow.disc.getGpuMetrics(); } catch { return null; } })() : null;
    const lod = (window.orbiflow.motion && typeof window.orbiflow.motion.lod === 'function') ? window.orbiflow.motion.lod() : null;
    const flags = (window.orbiflow.flags && typeof window.orbiflow.flags.get === 'function') ? window.orbiflow.flags.get() : null;
    const knobs = (window.orbiflow.knobs && typeof window.orbiflow.knobs.get === 'function') ? window.orbiflow.knobs.get() : null;

    // Proactively release WebGL contexts so long Safari sessions never exhaust WebKit GL context limits
    for (const gl of W.gls) {
      try {
        const ext = gl && !gl.isContextLost() && gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
      } catch {}
    }

    return finish({
      ok: true,
      mode: 'stepped',
      rows,
      perfDoesGpu,
      hasPerf,
      perfSummary,
      sync,
      fid,
      epGpuQueueMsMax: (ep && ep.gpuMetrics && Number.isFinite(ep.gpuMetrics.gpuQueueMsMax)) ? ep.gpuMetrics.gpuQueueMsMax : (discGm && Number.isFinite(discGm.gpuQueueMsMax) ? discGm.gpuQueueMsMax : null),
      lod,
      flags,
      knobs,
      state: { sig: st.sig, print: st.print, chart: st.chart, main: st.main, dec: !!st.dec, moving: !!st.moving },
      lacks,
      gls: W.gls.length,
      gpuRenderer,
      glErrors,
      pageErrors: (window.__safariErrors || []).slice(),
    });
  } catch (err) {
    return finish({
      ok: false,
      err: String(err && err.stack ? err.stack : err).slice(0, 400),
      pageErrors: (window.__safariErrors || []).slice(),
    });
  }
})();
`;

const REALTIME_TRACE_SCRIPT = `
const [cfg, done] = arguments;
(async () => {
  const finish = (obj) => {
    try { done(JSON.stringify(obj)); }
    catch (e) { done(JSON.stringify({ ok: false, err: 'serialize: ' + String(e && e.message || e) })); }
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const nFrames = cfg.nFrames;
    const nWarmup = cfg.nWarmup;
    const traceSpec = cfg.traceSpec;
    const isPlay = Array.isArray(traceSpec.actions) && traceSpec.actions.some((a) => a && a.kind === 'play');

    // Wait for app initialization
    const tBoot = performance.now();
    while (performance.now() - tBoot < 15000) {
      if (window.orbiflow && window.orbiflow.state && window.orbiflow.sync && window.orbiflow.perf) {
        const st = window.orbiflow.state();
        if (!st.settling && (isPlay || !st.moving)) break;
      }
      await sleep(40);
    }
    if (!(window.orbiflow && window.orbiflow.state)) {
      return finish({ ok: false, err: 'window.orbiflow.state missing after load' });
    }
    const { lacks } = await window.__untilPictured({ frame: () => sleep(16), breathe: sleep, real: () => performance.now() });

    // Warmup on real Safari rAF clock so shaders, vsync clockHz, and pacer stabilize
    const warmupMs = Math.max(300, Math.round(nWarmup * (1000 / 60)));
    if (isPlay && typeof window.orbiflow.goOn === 'function') {
      const playing = !!(window.orbiflow.play && window.orbiflow.play() && window.orbiflow.play().kind === 'go');
      if (!playing) window.orbiflow.goOn(true);
    }
    await sleep(warmupMs);

    let playTraceFn = window.orbiflow.perf && window.orbiflow.perf.playTrace;
    let createDriversFn = window.orbiflow.perf && window.orbiflow.perf.createDomTraceDrivers;
    if (typeof playTraceFn !== 'function' || typeof createDriversFn !== 'function') {
      const mod = await import('/__src/perf.js');
      playTraceFn = mod.playTrace;
      createDriversFn = mod.createDomTraceDrivers;
    }

    const drv = createDriversFn(document);
    const player = playTraceFn(traceSpec, drv);

    // Reset all rulers cleanly right before measurement window
    const hasPerf = !!(window.orbiflow.perf && typeof window.orbiflow.perf.summary === 'function');
    if (window.orbiflow.skipLog && typeof window.orbiflow.skipLog.setPaused === 'function') window.orbiflow.skipLog.setPaused(true);
    if (hasPerf && typeof window.orbiflow.perf.reset === 'function') window.orbiflow.perf.reset();
    if (window.orbiflow.sync && typeof window.orbiflow.sync.reset === 'function') window.orbiflow.sync.reset();
    if (window.orbiflow.fidelity && typeof window.orbiflow.fidelity.reset === 'function') window.orbiflow.fidelity.reset();
    if (window.orbiflow.latency && typeof window.orbiflow.latency.reset === 'function') window.orbiflow.latency.reset();
    if (window.orbiflow.skipLog && typeof window.orbiflow.skipLog.flush === 'function') { try { window.orbiflow.skipLog.flush('manual'); } catch {} }
    if (window.orbiflow.proto && typeof window.orbiflow.proto.reset === 'function') window.orbiflow.proto.reset();

    // Execute frame-indexed trace paced at 60 Hz on Safari's real rAF clock
    const stepMs = 1000 / 60;
    const rafDts = [];
    const wall0 = performance.now();
    await new Promise((resolve) => {
      let startTs = null;
      let prevTs = null;
      let nextFrame = 0;

      function tick(ts) {
        if (startTs === null) startTs = ts;
        if (prevTs !== null) {
          const dt = ts - prevTs;
          if (dt > 0.5 && dt < 2000) rafDts.push(dt);
        }
        prevTs = ts;

        const targetFrame = Math.min(nFrames - 1, Math.floor((ts - startTs) / stepMs));
        while (nextFrame <= targetFrame) {
          player.step(nextFrame);
          nextFrame++;
        }

        if (nextFrame >= nFrames && (ts - startTs) >= nFrames * stepMs) {
          player.stop();
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    const durationMs = Math.round(performance.now() - wall0);

    const gls = window.__safariGls || [];
    const glErrors = [];
    let gpuRenderer = '';
    for (let i = 0; i < gls.length; i++) {
      const gl = gls[i];
      try {
        if (gl && !gl.isContextLost()) {
          if (!gpuRenderer) {
            const dbg = gl.getExtension('WEBGL_debug_renderer_info');
            gpuRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : String(gl.getParameter(gl.RENDERER) || '');
          }
          const err = gl.getError();
          if (err && err !== gl.NO_ERROR) glErrors.push({ ctx: i, code: err });
        }
      } catch {}
    }

    const st = window.orbiflow.state();
    const perfSummary = hasPerf ? window.orbiflow.perf.summary() : null;
    const sync = (window.orbiflow.sync && typeof window.orbiflow.sync.get === 'function') ? window.orbiflow.sync.get() : null;
    const fid = (window.orbiflow.fidelity && typeof window.orbiflow.fidelity.get === 'function') ? window.orbiflow.fidelity.get() : null;
    const ep = (window.orbiflow.skipLog && typeof window.orbiflow.skipLog.flush === 'function') ? (() => { try { return window.orbiflow.skipLog.flush('manual'); } catch { return null; } })() : null;
    const discGm = (window.orbiflow.disc && typeof window.orbiflow.disc.getGpuMetrics === 'function') ? (() => { try { return window.orbiflow.disc.getGpuMetrics(); } catch { return null; } })() : null;
    const latency = (window.orbiflow.latency && typeof window.orbiflow.latency.get === 'function') ? window.orbiflow.latency.get() : null;
    const lod = (window.orbiflow.motion && typeof window.orbiflow.motion.lod === 'function') ? window.orbiflow.motion.lod() : null;
    const flags = (window.orbiflow.flags && typeof window.orbiflow.flags.get === 'function') ? window.orbiflow.flags.get() : null;
    const knobs = (window.orbiflow.knobs && typeof window.orbiflow.knobs.get === 'function') ? window.orbiflow.knobs.get() : null;

    for (const gl of gls) {
      try {
        const ext = gl && !gl.isContextLost() && gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
      } catch {}
    }

    return finish({
      ok: true,
      mode: 'realtime',
      durationMs,
      rafDts,
      hasPerf,
      perfSummary,
      sync,
      fid,
      epGpuQueueMsMax: (ep && ep.gpuMetrics && Number.isFinite(ep.gpuMetrics.gpuQueueMsMax)) ? ep.gpuMetrics.gpuQueueMsMax : (discGm && Number.isFinite(discGm.gpuQueueMsMax) ? discGm.gpuQueueMsMax : null),
      latency,
      lod,
      flags,
      knobs,
      state: { sig: st.sig, print: st.print, chart: st.chart, main: st.main, dec: !!st.dec, moving: !!st.moving },
      lacks,
      gls: gls.length,
      gpuRenderer,
      glErrors,
      pageErrors: (window.__safariErrors || []).slice(),
    });
  } catch (err) {
    return finish({
      ok: false,
      err: String(err && err.stack ? err.stack : err).slice(0, 400),
      pageErrors: (window.__safariErrors || []).slice(),
    });
  }
})();
`;

function summarizeCounts(perf, lod) {
  const c = (perf && perf.counts) || {};
  const pick = (name) => (c[name]
    ? { mean: round2(c[name].mean), p50: round2(c[name].p50), max: round2(c[name].max), sum: Math.round(c[name].sum || 0) }
    : null);
  const tilesPerf = pick('tilesRebuilt');
  const tilesRebuilt = tilesPerf || (lod
    ? {
        sum: (lod.addedTiles || 0),
        fullRebuilds: (lod.fullRebuilds || 0),
        reusedTiles: (lod.reusedTiles || 0),
        evictedTiles: (lod.evictedTiles || 0),
      }
    : null);
  return {
    fboPasses: pick('fboPasses'),
    cones: pick('cones'),
    blurPasses: pick('blurPasses'),
    tilesRebuilt,
    bands: pick('bands'),
    fluidSplats: pick('fluidSplats'),
  };
}

function compactSync(sync) {
  if (!sync) return null;
  return {
    frames: sync.frames || 0,
    skips: sync.skips || 0,
    skipPct: sync.frames > 0 ? round2((100 * (sync.skips || 0)) / sync.frames) : 0,
    handoverMs: sync.handoverMs
      ? { usual: round2(sync.handoverMs.usual), worst: round2(sync.handoverMs.worst) }
      : null,
    slowFrames: Array.isArray(sync.slowFrames) ? sync.slowFrames : [],
    clockHz: round2(sync.clockHz || 0),
    paceHz: round2(sync.paceHz || 0),
    displayHz: round2(sync.displayHz || 0),
    drawHz: round2(sync.drawHz || 0),
    every: sync.every || 1,
    by: sync.by || '',
    ahead: !!sync.ahead,
    face: sync.mark ? sync.mark.face : '',
    events: Array.isArray(sync.events) ? sync.events : [],
  };
}

function topStagesText(stages, limit = 3) {
  if (!stages) return '';
  const items = Object.entries(stages)
    .filter(([, v]) => v && v.mean > 0.01)
    .sort((a, b) => b[1].mean - a[1].mean)
    .slice(0, limit)
    .map(([k, v]) => `${k}=${f2(v.mean)}ms`);
  return items.length ? ` [${items.join(' ')}]` : '';
}

function buildTraceUrl(host, port, trace, { opt, q, tier, gpuFrame, nonce }) {
  const qs = [`safari_run=${encodeURIComponent(nonce)}`];
  if (opt) qs.push(`opt=${encodeURIComponent(opt)}`);
  if (q) qs.push(`q=${encodeURIComponent(q)}`);
  if (tier) qs.push(`tier=${encodeURIComponent(tier)}`);
  if (gpuFrame) qs.push('gpuFrame=1');
  const hash = trace.hash ? `#${trace.hash}` : '';
  return `http://${host}:${port}/index.html?${qs.join('&')}${hash}`;
}

function activateSafariMac() {
  if (process.platform !== 'darwin') return;
  try {
    execFileSync('osascript', ['-e', 'tell application "Safari" to activate'], { stdio: 'ignore', timeout: 3000 });
  } catch {}
}

/**
 * Refuse locked, unknown, or unavailable iOS target when `--ios-udid` is specified. `m1` and `m4` are found by their
 * chip in this Mac's own device list (bench-ios.mjs `IPAD_ALIASES`); the id to drive is `deviceInfo.udid`.
 */
export function assertSafariTargetReady(iosUdidSpec, deps = {}) {
  const spec = String(iosUdidSpec || '').trim();
  return spec ? assertIosDeviceReady(spec, deps) : null;
}

/** Run Safari WebKit/Metal benchmarks across resolved traces and return structured report. */
export async function runSafariBench(opts = {}) {
  const htmlPath = path.resolve(opts.html || DEFAULT_HTML);
  const traces = resolveSafariTraces(opts.trace || 'core');
  const stepped = !!opts.stepped;
  const gpuFrame = stepped ? (opts.noGpu ? false : true) : !!opts.gpuFrame;
  const target = assertSafariTargetReady(opts.iosUdid, opts.deviceDeps);
  const iosUdid = target ? target.deviceInfo.udid : null;
  const serveHost = opts.host || (iosUdid ? detectLanIp() : '127.0.0.1');
  const bindHost = iosUdid ? '0.0.0.0' : '127.0.0.1';
  const activate = iosUdid ? false : (opts.activate !== undefined ? !!opts.activate : !stepped);
  const framesOverride = opts.frames ? Math.max(1, Math.floor(Number(opts.frames))) : null;
  const warmupOverride = opts.warmup !== undefined && opts.warmup !== null ? Math.max(0, Math.floor(Number(opts.warmup))) : null;
  const repeats = Math.max(1, Math.floor(Number(opts.repeats ?? 1)));
  const optStr = opts.opt || '';
  const qStr = opts.q || '';
  const tierStr = opts.tier !== undefined && opts.tier !== null ? String(opts.tier) : '';
  const viewport = typeof opts.viewport === 'string'
    ? parseViewport(opts.viewport)
    : (opts.viewport || { width: 1280, height: 960 });
  const quiet = !!opts.quiet || !!opts.json || !!opts.compact;
  const driverBin = resolveSafariDriverBin(opts.safaridriver);
  const htmlBuild = extractBuildInfo({ htmlPath });

  const srv = await startSafariHtmlServer(htmlPath, { stepped, bindHost });
  const driver = new SafariDriverClient(driverBin, {
    iosUdid,
    sessionTimeoutMs: opts.sessionTimeoutMs,
  });
  let caffeinateProc = null;
  if (activate && process.platform === 'darwin') {
    try {
      // Assert brief user activity so an idle-dimmed display wakes, then keep it awake for the suite.
      execFileSync('caffeinate', ['-u', '-t', '2'], { stdio: 'ignore', timeout: 3000 });
      caffeinateProc = spawn('caffeinate', ['-d', '-i', '-w', String(process.pid)], { stdio: 'ignore' });
      caffeinateProc.unref();
    } catch {}
  }

  const onSig = async () => {
    if (caffeinateProc) { try { caffeinateProc.kill('SIGTERM'); } catch {} }
    await driver.close();
    await srv.close();
    process.exit(130);
  };
  process.once('SIGINT', onSig);
  process.once('SIGTERM', onSig);

  const runs = [];
  let actualViewport = null;
  let gpuRenderer = '';
  let browserVersion = '';
  let deviceName = '';

  try {
    await driver.start();
    browserVersion = driver.capabilities.browserVersion || driver.capabilities['safari:platformVersion'] || '';
    deviceName = driver.capabilities['safari:deviceName'] || '';
    await driver.navigate(`http://${serveHost}:${srv.port}/index.html?safari_run=viewport_init#k=3333`);
    actualViewport = await driver.setViewport(viewport.width, viewport.height);
    if (activate) activateSafariMac();

    if (!quiet) {
      const modeTag = stepped
        ? `stepped 1/60s${gpuFrame ? ' + gpuFrame=1' : ''}`
        : `real-time${gpuFrame ? ' + gpuFrame=1' : ''}`;
      const targetTag = iosUdid
        ? `${target?.deviceInfo?.alias ? `iPad (${target.deviceInfo.alias.toUpperCase()})` : 'iOS Device'} | iPadOS/iOS Safari ${browserVersion || 'unknown'}`
        : `Safari ${browserVersion || 'unknown'}`;
      console.log(
        `bench-safari (${targetTag} | ${modeTag} | `
        + `vp=${actualViewport.width}x${actualViewport.height}@${actualViewport.dpr}x`
        + `${!iosUdid && actualViewport.width !== viewport.width ? ` [req ${viewport.width}x${viewport.height}]` : ''}`
        + `${optStr ? ` | opt=${optStr}` : ''}${qStr ? ` | q=${qStr}` : ''}${tierStr ? ` | tier=${tierStr}` : ''})`,
      );
      console.log(`  html=${scrubText(htmlPath)} | ${traces.length} trace(s) x ${repeats} repeat(s)`);
    }

    for (const trace of traces) {
      const nFrames = framesOverride || trace.frames || 180;
      const nWarmup = warmupOverride !== null
        ? warmupOverride
        : (stepped ? (trace.warmup ?? 90) : 45);

      for (let r = 0; r < repeats; r++) {
        const nonce = `${trace.id}_${r + 1}_${crypto.randomBytes(3).toString('hex')}`;
        const url = buildTraceUrl(serveHost, srv.port, trace, { opt: optStr, q: qStr, tier: tierStr, gpuFrame, nonce });

        await driver.navigate(url);
        if (activate) activateSafariMac();
        const script = stepped ? STEPPED_TRACE_SCRIPT : REALTIME_TRACE_SCRIPT;
        const rawJson = await driver.execAsync(script, [{
          nFrames,
          nWarmup,
          gpuFrame,
          traceSpec: { ...trace, frames: nFrames },
        }]);

        let raw;
        try {
          raw = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
        } catch (e) {
          raw = { ok: false, err: `Invalid JSON from Safari: ${String(rawJson).slice(0, 160)}` };
        }

        const fault = raw && raw.ok ? pictureFault(trace, { ...raw.state, lacks: raw.lacks }) : '';
        if (fault) raw = { ok: false, err: fault, pageErrors: raw.pageErrors };
        if (!raw || !raw.ok) {
          const failErrs = [];
          for (const e of [...((raw && raw.pageErrors) || []), (raw && raw.err) || 'Unknown Safari runner failure']) {
            if (e && !failErrs.includes(e)) failErrs.push(e);
          }
          const failRow = {
            id: trace.id,
            priority: trace.priority,
            group: trace.group,
            label: trace.label,
            run: r + 1,
            ok: false,
            err: (raw && raw.err) || 'Unknown Safari runner failure',
            errorCount: failErrs.length,
            errors: failErrs,
          };
          runs.push(failRow);
          if (!quiet) console.error(`${trace.id.padEnd(24)} r${r + 1} | ERROR (${failRow.errorCount}): ${failRow.err}`);
          continue;
        }

        if (raw.gpuRenderer && !gpuRenderer) gpuRenderer = raw.gpuRenderer;

        const perf = raw.perfSummary || null;
        const sync = compactSync(raw.sync);
        const counts = summarizeCounts(perf, raw.lod);

        // Script & GPU stats: prefer window.orbiflow.perf.summary() (pure script separated from gpuFrame=1 finishGl)
        let scriptStats;
        let gpuStats = null;
        if (perf && perf.scriptTotalMs && perf.scriptTotalMs.n > 0) {
          scriptStats = perf.scriptTotalMs;
        } else if (Array.isArray(raw.rows)) {
          scriptStats = statsOf(raw.rows.map((x) => x[0] + x[1]));
        } else {
          scriptStats = statsOf([]);
        }

        if (perf && perf.gpuTotalMs && perf.gpuTotalMs.n > 0) {
          gpuStats = perf.gpuTotalMs;
        } else if (gpuFrame && Array.isArray(raw.rows) && !raw.perfDoesGpu) {
          gpuStats = statsOf(raw.rows.map((x) => x[2]));
        }

        const glErrStrings = (raw.glErrors || []).map((g) => `WebGL gl.getError(ctx=${g.ctx})=0x${Number(g.code).toString(16)}`);
        const mergedErrors = [];
        for (const e of [...(raw.pageErrors || []), ...glErrStrings]) {
          if (e && !mergedErrors.includes(e)) mergedErrors.push(e);
        }
        const totalErrors = mergedErrors.length;
        const fid = raw.fid || null;
        const popsByKind = {};
        for (const ev of ((fid && fid.events) || [])) {
          const k = (ev && ev.kind) || 'unknown';
          popsByKind[k] = (popsByKind[k] || 0) + 1;
        }

        const row = {
          id: trace.id,
          priority: trace.priority,
          group: trace.group,
          label: trace.label,
          run: r + 1,
          ok: totalErrors === 0,
          mode: raw.mode,
          frames: nFrames,
          warmup: nWarmup,
          perfFrames: perf ? perf.frames : 0,
          durationMs: raw.durationMs ?? null,
          script: scriptStats,
          gpu: gpuStats,
          scriptMean: round2(scriptStats.mean),
          scriptP50: round2(scriptStats.p50),
          scriptP95: round2(scriptStats.p95),
          scriptP99: round2(scriptStats.p99),
          scriptMax: round2(scriptStats.max),
          gpuMean: gpuStats ? round2(gpuStats.mean) : null,
          gpuP50: gpuStats ? round2(gpuStats.p50) : null,
          gpuP95: gpuStats ? round2(gpuStats.p95) : null,
          gpuP99: gpuStats ? round2(gpuStats.p99) : null,
          gpuMax: gpuStats ? round2(gpuStats.max) : null,
          totP50: round2(scriptStats.p50 + (gpuStats ? gpuStats.p50 : 0)),
          totP95: round2(scriptStats.p95 + (gpuStats ? gpuStats.p95 : 0)),
          stages: perf ? perf.stages : null,
          counts,
          sync,
          pops: fid ? (fid.pops || 0) : 0,
          popsByKind,
          fidGrade: fid ? (fid.grade || 'sharp') : null,
          blurry: fid ? fid.grade === 'blurry' : false,
          worstPpt: fid && fid.worstPpt ? round2(fid.worstPpt) : null,
          dyeRes: fid ? (fid.dyeRes || 0) : 0,
          ghostFrames: fid && fid.ghost ? (fid.ghost.ghostFrames || 0) : 0,
          anomalies: fid && Array.isArray(fid.anomalies) ? fid.anomalies : [],
          gpuQueueMsMax: raw.epGpuQueueMsMax ?? null,
          flags: raw.flags,
          knobs: raw.knobs,
          state: raw.state,
          gls: raw.gls,
          gpuRenderer: raw.gpuRenderer || gpuRenderer,
          errs: raw.pageErrors ? raw.pageErrors.length : 0,
          glErrs: raw.glErrors ? raw.glErrors.length : 0,
          errorCount: totalErrors,
          errors: mergedErrors,
          glErrors: raw.glErrors || [],
        };
        runs.push(row);

        if (!quiet) {
          const gpuStr = gpuStats
            ? ` | gpu p50=${f2(row.gpuP50).padStart(5)} p95=${f2(row.gpuP95).padStart(5)}ms | tot=${f2(row.totP50).padStart(5)}ms`
            : '';
          const syncStr = !stepped && sync
            ? ` | skips=${String(sync.skips).padStart(2)}/${sync.frames} (${sync.skipPct.toFixed(1)}% ${sync.by}) `
              + `ho=${sync.handoverMs ? `${f2(sync.handoverMs.usual)}/${f2(sync.handoverMs.worst)}` : '-'}ms `
              + `hz=${Math.round(sync.clockHz || sync.displayHz)}/${sync.every}`
              + `${sync.frames > 0 && sync.clockHz > 0 && sync.clockHz < 55 ? ' [30Hz-throttled]' : ''}`
            : '';
          const fboStr = counts.fboPasses ? ` fbo=${counts.fboPasses.p50}` : '';
          const errStr = totalErrors ? ` ERR=${row.errs} GLERR=${row.glErrs}` : '';
          console.log(
            `${trace.id.padEnd(24)} r${r + 1} | scr p50=${f2(row.scriptP50).padStart(5)} p95=${f2(row.scriptP95).padStart(5)}ms`
            + `${gpuStr}${syncStr}${fboStr}${topStagesText(row.stages, 3)}${errStr}`,
          );
        }
      }
    }

    // Clear last document before ending session
    try { await driver.navigate('about:blank'); } catch {}
  } finally {
    process.off('SIGINT', onSig);
    process.off('SIGTERM', onSig);
    if (caffeinateProc) { try { caffeinateProc.kill('SIGTERM'); } catch {} }
    await driver.close();
    await srv.close();
  }

  // Per-trace aggregate summaries (median across repeats)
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
        mean: round2(medianOf(vals.map((v) => v.mean))),
        p50: round2(medianOf(vals.map((v) => v.p50))),
        p95: round2(medianOf(vals.map((v) => v.p95))),
        p99: round2(medianOf(vals.map((v) => v.p99))),
        max: round2(medianOf(vals.map((v) => v.max))),
      };
    }
    const hasGpu = groupRuns.some((r) => r.gpuP50 !== null);
    const hasSync = groupRuns.some((r) => r.sync !== null);
    summaries.push({
      id: trace.id,
      priority: trace.priority,
      group: trace.group,
      label: trace.label,
      repeats: groupRuns.length,
      frames: groupRuns[0].frames,
      scriptMean: round2(medianOf(groupRuns.map((r) => r.scriptMean))),
      scriptP50: round2(medianOf(groupRuns.map((r) => r.scriptP50))),
      scriptP95: round2(medianOf(groupRuns.map((r) => r.scriptP95))),
      scriptP99: round2(medianOf(groupRuns.map((r) => r.scriptP99))),
      scriptMax: round2(medianOf(groupRuns.map((r) => r.scriptMax))),
      gpuMean: hasGpu ? round2(medianOf(groupRuns.map((r) => r.gpuMean))) : null,
      gpuP50: hasGpu ? round2(medianOf(groupRuns.map((r) => r.gpuP50))) : null,
      gpuP95: hasGpu ? round2(medianOf(groupRuns.map((r) => r.gpuP95))) : null,
      gpuP99: hasGpu ? round2(medianOf(groupRuns.map((r) => r.gpuP99))) : null,
      gpuMax: hasGpu ? round2(medianOf(groupRuns.map((r) => r.gpuMax))) : null,
      totP50: round2(medianOf(groupRuns.map((r) => r.totP50))),
      totP95: round2(medianOf(groupRuns.map((r) => r.totP95))),
      skips: hasSync ? Math.round(medianOf(groupRuns.map((r) => r.sync ? r.sync.skips : 0))) : null,
      skipPct: hasSync ? round2(medianOf(groupRuns.map((r) => r.sync ? r.sync.skipPct : 0))) : null,
      handoverUsualMs: hasSync ? round2(medianOf(groupRuns.map((r) => (r.sync && r.sync.handoverMs) ? r.sync.handoverMs.usual : NaN))) : null,
      handoverWorstMs: hasSync ? round2(medianOf(groupRuns.map((r) => (r.sync && r.sync.handoverMs) ? r.sync.handoverMs.worst : NaN))) : null,
      clockHz: hasSync ? round2(medianOf(groupRuns.map((r) => r.sync ? r.sync.clockHz : 0))) : null,
      every: hasSync ? Math.round(medianOf(groupRuns.map((r) => r.sync ? r.sync.every : 1))) : null,
      fboPassesP50: groupRuns[0].counts && groupRuns[0].counts.fboPasses ? groupRuns[0].counts.fboPasses.p50 : null,
      conesP50: groupRuns[0].counts && groupRuns[0].counts.cones ? groupRuns[0].counts.cones.p50 : null,
      blurPassesP50: groupRuns[0].counts && groupRuns[0].counts.blurPasses ? groupRuns[0].counts.blurPasses.p50 : null,
      gls: groupRuns[0].gls,
      errs: groupRuns.reduce((s, r) => s + (r.errs || 0), 0),
      glErrs: groupRuns.reduce((s, r) => s + (r.glErrs || 0), 0),
      errorCount: groupRuns.reduce((s, r) => s + (r.errorCount || 0), 0),
      errors: groupRuns.flatMap((r) => r.errors || []),
      pops: Math.round(medianOf(groupRuns.map((r) => r.pops || 0))),
      worstPpt: groupRuns.some((r) => r.worstPpt !== null) ? round2(medianOf(groupRuns.map((r) => r.worstPpt ?? NaN))) : null,
      blurry: groupRuns.some((r) => r.blurry),
      ghostFrames: Math.round(medianOf(groupRuns.map((r) => r.ghostFrames || 0))),
      gpuQueueMsMax: groupRuns.some((r) => r.gpuQueueMsMax !== null) ? round2(medianOf(groupRuns.map((r) => r.gpuQueueMsMax ?? NaN))) : null,
      stages: stageNames.size ? stages : null,
    });
  }

  const allErrors = [];
  let totalErrorCount = 0;
  const errorRuns = runs.filter((r) => (r.errorCount || 0) > 0 || r.ok === false);
  for (const r of runs) {
    totalErrorCount += r.errorCount || 0;
    for (const e of (r.errors || [])) {
      if (e && !allErrors.includes(e)) allErrors.push(e);
    }
  }
  const reportOk = runs.length > 0 && runs.every((r) => r.ok === true && (r.errorCount || 0) === 0);
  if (!quiet && totalErrorCount > 0) {
    console.error(`\nFAIL [zero-error-gate]: ${totalErrorCount} JS/WebGL error(s) across ${errorRuns.length} run(s):`);
    for (const r of errorRuns) {
      console.error(`  - ${r.id} r${r.run}: ${(r.errors || []).slice(0, 3).join(' | ') || r.err || 'failed'}`);
    }
  }

  const maskedUdid = iosUdid ? maskIdentifier(target?.deviceInfo?.alias ? `ipad-${target.deviceInfo.alias}-udid` : 'ios-udid') : null;
  return {
    schema: 'orbiflow-bench-safari/v1',
    ok: reportOk,
    zeroErrorGatePass: totalErrorCount === 0,
    errorCount: totalErrorCount,
    errors: allErrors,
    meta: {
      runner: 'bench-safari',
      buildId: htmlBuild.buildId || null,
      browser: iosUdid ? 'iOS Safari' : 'Safari',
      browserVersion,
      device: iosUdid ? (target?.deviceInfo?.model || 'iOS device') : null,
      deviceAlias: target?.deviceInfo?.alias || null,
      iosUdid: opts.rawIds ? (iosUdid || null) : maskedUdid,
      gpuRenderer,
      html: opts.rawIds ? htmlPath : path.basename(htmlPath),
      traceSpec: opts.trace || 'core',
      mode: stepped ? 'stepped' : 'realtime',
      stepped,
      gpuFrame,
      frames: framesOverride,
      repeats,
      opt: optStr || null,
      q: qStr || null,
      requestedViewport: viewport,
      viewport: actualViewport,
      host: opts.rawIds ? os.hostname() : 'local',
      platform: process.platform,
      arch: process.arch,
      node: process.version,
      timestamp: new Date().toISOString(),
    },
    runs,
    summaries,
  };
}

/** Produce a compact single-object summary of a bench-safari report (saves ~95% stdout tokens vs --json). */
export function buildSafariCompactSummary(report, outPath = null) {
  const list = Array.isArray(report?.summaries) ? report.summaries : [];
  const totSkips = list.reduce((s, r) => s + (r.skips || 0), 0);
  const totFrames = list.reduce((s, r) => s + (r.frames || 0), 0);
  const totPops = list.reduce((s, r) => s + (r.pops || 0), 0);
  const totGhosts = list.reduce((s, r) => s + (r.ghostFrames || 0), 0);
  const hotspots = list
    .filter((r) => (r.errorCount || 0) > 0 || (r.skips || 0) > 0 || (r.pops || 0) > 0 || (r.ghostFrames || 0) > 0 || (r.totP95 || 0) >= 14)
    .sort((a, b) => ((b.errorCount || 0) * 1000 + (b.skipPct || 0) * 20 + (b.totP95 || 0)) - ((a.errorCount || 0) * 1000 + (a.skipPct || 0) * 20 + (a.totP95 || 0)))
    .slice(0, 8)
    .map((r) => ({ id: r.id, scrP95: r.scriptP95, gpuP95: r.gpuP95, skips: r.skips, pops: r.pops, ghosts: r.ghostFrames, errs: r.errorCount }));
  return {
    ok: !!report?.ok,
    buildId: report?.meta?.buildId || null,
    browser: report?.meta?.browser || 'Safari',
    mode: report?.meta?.mode || 'realtime',
    cases: list.length,
    zeroSkip: list.filter((r) => (r.skips || 0) === 0 && (r.errorCount || 0) === 0).length,
    skips: totSkips,
    frames: totFrames,
    skipPct: totFrames > 0 ? round2((100 * totSkips) / totFrames) : 0,
    pops: totPops,
    ghostFrames: totGhosts,
    errorCount: report?.errorCount || 0,
    hotspots,
    out: outPath || null,
  };
}

function parseCliArgs(argv) {
  const opts = {
    html: DEFAULT_HTML,
    trace: 'core',
    stepped: false,
    gpuFrame: false,
    noGpu: false,
    frames: null,
    warmup: null,
    repeats: 1,
    opt: '',
    q: '',
    tier: '',
    iosUdid: '',
    host: '',
    activate: undefined,
    viewport: '1280x960',
    json: false,
    compact: false,
    rawIds: false,
    sessionTimeoutMs: DEFAULT_SAFARI_SESSION_TIMEOUT_MS,
    failOnError: false,
    out: null,
    safaridriver: null,
    list: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { opts.help = true; continue; }
    if (a === '--list') { opts.list = true; continue; }
    if (a === '--stepped') { opts.stepped = true; continue; }
    if (a === '--gpu-frame') { opts.gpuFrame = true; continue; }
    if (a === '--no-gpu') { opts.noGpu = true; continue; }
    if (a === '--activate') { opts.activate = true; continue; }
    if (a === '--no-activate') { opts.activate = false; continue; }
    if (a === '--json') { opts.json = true; continue; }
    if (a === '--compact') { opts.compact = true; continue; }
    if (a === '--raw-ids') { opts.rawIds = true; continue; }
    if (a === '--fail-on-error') { opts.failOnError = true; continue; }
    if (a === '--mobile') {
      const next = argv[i + 1];
      if (next && /^\d+x\d+$/i.test(next)) {
        opts.viewport = next;
        i++;
      } else {
        opts.viewport = '390x844';
      }
      continue;
    }
    const next = argv[i + 1];
    if (a === '--html') { opts.html = next; i++; }
    else if (a === '--trace') { opts.trace = next; i++; }
    else if (a === '--frames') { opts.frames = Number(next); i++; }
    else if (a === '--warmup') { opts.warmup = Number(next); i++; }
    else if (a === '--repeats') { opts.repeats = Number(next); i++; }
    else if (a === '--opt') { opts.opt = next || ''; i++; }
    else if (a === '--q') { opts.q = next || ''; i++; }
    else if (a === '--tier') { opts.tier = next || ''; i++; }
    else if (a === '--ios-udid' || a === '--udid') { opts.iosUdid = next || ''; i++; }
    else if (a === '--host') { opts.host = next || ''; i++; }
    else if (a === '--viewport') { opts.viewport = next; i++; }
    else if (a === '--out') { opts.out = next; i++; }
    else if (a === '--session-timeout-ms') { opts.sessionTimeoutMs = Number(next); i++; }
    else if (a === '--safaridriver') { opts.safaridriver = next; i++; }
    else throw new Error(`Unknown option: ${a}`);
  }
  return opts;
}

function printUsage() {
  console.log(
    'Usage: node tools/perf/bench-safari.mjs [options]\n\n'
    + '  --html <path>             Built HTML bundle (default: docs/index.html)\n'
    + '  --trace <spec>            Trace group or IDs: core (default), telemetry, jets, all, p1, p2, or comma-separated IDs\n'
    + '  --stepped                 Run on deterministic 1/60 s virtual clock + ?gpuFrame=1 end-of-frame GPU timing\n'
    + '  --gpu-frame               Enable ?gpuFrame=1 in real-time mode too\n'
    + '  --no-gpu                  Disable ?gpuFrame=1 in --stepped mode\n'
    + '  --fail-on-error           Exit non-zero if any JS/console/WebGL shader error occurs (always fails ok=false)\n'
    + '  --opt <k:v,...>           Runtime optimization flags (?opt=...)\n'
    + '  --q <k:v,...>             Quality knob overrides (?q=...)\n'
    + '  --tier <auto|0|1|2>       Quality tier override (?tier=...)\n'
    + '  --ios-udid <m1|m4|UDID>   Drive physical iPad/iOS Safari over USB via safaridriver (no Developer Mode needed)\n'
    + '  --host <ip>               Host LAN IP for --ios-udid (default: auto-detected en0 IP)\n'
    + '  --activate / --no-activate Activate Safari & keep display awake in real-time mode (default: on in real-time)\n'
    + '  --frames <N>              Override frame count per trace (default: trace.frames = 180)\n'
    + '  --warmup <N>              Override warmup frames\n'
    + '  --repeats <N>             Repeats per trace (default: 1)\n'
    + '  --viewport <WxH>          Fixed Safari inner viewport (default: 1280x960)\n'
    + '  --mobile [WxH]            Mobile Safari viewport shortcut (default: 390x844)\n'
    + '  --out <file>              Write full JSON report to file\n'
    + '  --compact                 Suppress per-trace lines and print one compact JSON summary\n'
    + '  --session-timeout-ms <N>  Timeout for WebDriver POST /session (default: 15000 ms)\n'
    + '  --json                    Print full JSON report to stdout\n'
    + '  --safaridriver <path>     Override safaridriver binary path\n'
    + '  --list                    List resolved traces and exit\n',
  );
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
    printUsage();
    process.exit(0);
  }
  if (opts.list) {
    const list = resolveSafariTraces(opts.trace);
    console.log(`Safari traces for --trace ${opts.trace} (${list.length} of ${TRACES.length}):`);
    for (const t of list) {
      console.log(`  ${t.id.padEnd(26)} [p${t.priority} ${t.group.padEnd(7)}] #${t.hash}`);
    }
    process.exit(0);
  }
  const report = await runSafariBench(opts);
  if (opts.out) {
    const absOut = path.resolve(opts.out);
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    fs.writeFileSync(absOut, JSON.stringify(report, null, 2));
    if (!opts.json && !opts.compact) console.log(`Wrote JSON report to ${opts.rawIds ? absOut : opts.out}`);
  }
  if (opts.compact) {
    console.log(JSON.stringify(buildSafariCompactSummary(report, opts.out)));
  } else if (opts.json) {
    console.log(JSON.stringify(report));
  }
  process.exit(report.ok && (!opts.failOnError || report.errorCount === 0) ? 0 : 1);
}
