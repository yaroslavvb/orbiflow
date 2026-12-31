#!/usr/bin/env node
// webkit-fps-gate.mjs — Laptop macOS WebKit (Apple Metal WebGL2) frame-rate gate across all prints.
//
// Why (n-1212-195231 / n-1212-195519): on Sat 12 Dec 2026 in Safari on his M5 laptop, Scrolls on *532 and 532
// dropped to 26.9-34.4 fps (~46 ms/frame on c0b1dc2), and later moving spherical Scrolls/Clocks with generator
// marks on stalled at 30.0 fps (~20 ms/frame uploading a 3410x2164 2D overlay every frame). He asked for a laptop
// frame-rate gate so regressions like this are caught automatically.
//
// How: opens this Mac's own WebKit via tools/lib/webkit.mjs (openWebKit, off-screen, collector-refused, 127.0.0.1
// only) at the canonical `laptop` profile (tools/lib/devices.mjs: 1705x1082 @ 2x). Off-screen macOS WebKit has no
// visible display-link and throttles idle rAF, so each case runs on a deterministic 60 Hz stepped clock with
// COOP/COEP sub-ms performance.now() and end-of-frame Metal GPU sync (gl.finish + 1x1 readPixels + visible 2D
// canvas 1x1 flush). Each frame's work duration is quantized onto 60 Hz display beats to compute effective `fps`,
// worst 1-second sliding-window `min1sFps`, `skips`, and `p95Ms`, matching src/latency.js.
//
// A case is timed once its pane has its picture, and fails where it has none or shows another print, chart or surface than the
// case's: on this clock its frames are over before the page's programs are there (tools/lib/pane-ready.mjs has the story). Until
// Sun 27 Dec 2026 nothing asked, and an empty pane ran at 60.
//
// Usage:
//   node tools/webkit-fps-gate.mjs                          gate docs/index.html across all 14 laptop cases
//   node tools/webkit-fps-gate.mjs --build                  build current src/ to a temp HTML and gate it
//   node tools/webkit-fps-gate.mjs --html <path>            gate any HTML bundle (e.g. historical c0b1dc2)
//   node tools/webkit-fps-gate.mjs --only scrolls,clocks    filter by case id or print name
//   node tools/webkit-fps-gate.mjs --frames 90 --min-fps 55 --min-1s-fps 50 --max-p95 16.67 [--json] [--out FILE]
//
// Exit 0: all cases meet the laptop frame-rate floor. 1: at least one case failed. 2: no WebKit or bad args.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openWebKit, whyNoWebKit } from './lib/webkit.mjs';
import { pick } from './lib/devices.mjs';
import { paneReadyScript, pictureFault } from './lib/pane-ready.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

export const DEFAULT_FLOORS = Object.freeze({
  targetHz: 60,
  minFps: 55,
  min1sFps: 50,
  maxP95Ms: 16.67,
});

/** Canonical laptop WebKit frame-rate matrix covering all 9 menu prints plus the n-1212-195231 Scrolls/Clocks hotspots. */
export const LAPTOP_WEBKIT_CASES = Object.freeze([
  {
    id: 's532-scrolls-marks0-wheel',
    label: '*532 Scrolls globe (marks=0, wheel; n-1212-195231)',
    print: 'scrolls',
    hash: 'k=*532&print=scrolls&marks=0&v=-0.1662525_-0.8014687_0.552114_0.1586761&z=0.92&eye=2.855_-0.429_1_-2.475&rate=8',
    mode: 'wheel',
  },
  {
    id: 's532-scrolls-marks1-wheel',
    label: '*532 Scrolls globe (marks=1, wheel; default marks)',
    print: 'scrolls',
    hash: 'k=*532&print=scrolls&marks=1&v=-0.1662525_-0.8014687_0.552114_0.1586761&z=0.92&eye=2.855_-0.429_1_-2.475&rate=8',
    mode: 'wheel',
  },
  {
    id: 's532-scrolls-marks0-play8',
    label: '*532 Scrolls globe (marks=0, Play x8)',
    print: 'scrolls',
    hash: 'k=*532&print=scrolls&marks=0&v=-0.1662525_-0.8014687_0.552114_0.1586761&z=0.92&eye=2.855_-0.429_1_-2.475&rate=8',
    mode: 'play',
  },
  {
    id: '532-scrolls-marks1-drag',
    label: '532 Scrolls globe (marks=1, drag; ep 13656/13662)',
    print: 'scrolls',
    hash: 'k=532&print=scrolls&marks=1&z=1&rate=8',
    mode: 'drag',
  },
  {
    id: 's532-clocks-marks1-wheel',
    label: '*532 Clocks globe (marks=1, wheel)',
    print: 'clocks',
    hash: 'k=*532&print=clocks&marks=1&v=-0.1662525_-0.8014687_0.552114_0.1586761&z=0.92&eye=2.855_-0.429_1_-2.475&rate=8',
    mode: 'wheel',
  },
  {
    id: '3333-scrolls-disc-play8',
    label: '3333 Scrolls disc (Play x8)',
    print: 'scrolls',
    hash: 'k=3333&print=scrolls&marks=0&rate=8',
    mode: 'play',
  },
  {
    id: '3333-scrolls-uhp-play16',
    label: '3333 Scrolls UHP (Play x16; n-1213-085638)',
    print: 'scrolls',
    hash: 'k=3333&chart=uhp&print=scrolls&marks=0&rate=16',
    mode: 'play',
  },
  {
    id: 's532-jets-play8',
    label: '*532 Jets globe (Play x8)',
    print: 'jets',
    hash: 'k=*532&print=jets&marks=0&z=0.92&rate=8',
    mode: 'play',
  },
  {
    id: 's532-chain-play8',
    label: '*532 Chainmail globe (Play x8)',
    print: 'chain',
    hash: 'k=*532&print=chain&marks=0&z=0.92&rate=8',
    mode: 'play',
  },
  {
    id: 's532-drops-play8',
    label: '*532 Drops globe (Play x8)',
    print: 'drops',
    hash: 'k=*532&print=drops&marks=0&z=0.92&rate=8',
    mode: 'play',
  },
  {
    id: 's532-pebbles-play8',
    label: '*532 Pebbles globe (Play x8)',
    print: 'pebbles',
    hash: 'k=*532&print=pebbles&marks=0&z=0.92&rate=8',
    mode: 'play',
  },
  {
    id: 's532-waves-play8',
    label: '*532 Ripples globe (Play x8)',
    print: 'waves',
    hash: 'k=*532&print=waves&marks=0&z=0.92&rate=8',
    mode: 'play',
  },
  {
    id: 's532-fields-play8',
    label: '*532 Waves globe (Play x8)',
    print: 'fields',
    hash: 'k=*532&print=fields&marks=0&z=0.92&rate=8',
    mode: 'play',
  },
  {
    id: '3333-weave-play8',
    label: '3333 Weave disc (Play x8)',
    print: 'weave',
    hash: 'k=3333&print=weave&marks=0&rate=8',
    mode: 'play',
  },
  {
    id: 's532-draw-play8',
    label: '*532 Draw globe (Play x8)',
    print: 'draw',
    hash: 'k=*532&print=draw&marks=0&z=0.92&rate=8',
    mode: 'play',
  },
]);

const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
const round1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : 0);

/** Display presentation interval (ms) occupied by a frame whose total work took `workMs` on a `targetHz` display. */
export function frameSlotMs(workMs, targetHz = 60) {
  const hz = Number.isFinite(targetHz) && targetHz > 0 ? targetHz : 60;
  const beat = 1000 / hz;
  const w = Number.isFinite(workMs) && workMs > 0 ? workMs : 0;
  const beats = w <= beat ? 1 : Math.ceil(w / beat);
  return beats * beat;
}

/** Worst 1-second sliding-window FPS over display frame intervals `effDts` (mirrors src/latency.js). */
export function computeMin1sFps(effDts, minWindowMs = 500) {
  if (!Array.isArray(effDts) || !effDts.length) return 0;
  let total = 0;
  for (let i = 0; i < effDts.length; i++) total += effDts[i];
  if (!(total > 0)) return 0;
  let minFps = null;
  let winSum = 0;
  let winStart = 0;
  for (let i = 0; i < effDts.length; i++) {
    winSum += effDts[i];
    while (i > winStart && (winSum - effDts[winStart]) >= 1000) {
      winSum -= effDts[winStart++];
    }
    if (winSum >= minWindowMs) {
      const f = (1000 * (i - winStart + 1)) / winSum;
      if (minFps === null || f < minFps) minFps = f;
    }
  }
  return minFps !== null ? minFps : (1000 * effDts.length) / total;
}

function quantile(arr, q) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.max(0, Math.min(s.length - 1, Math.floor(s.length * q)))];
}

/** Summarize per-frame CPU, Metal GPU, and 2D canvas flush durations into quantized FPS, min1sFps, skips, and quantiles. */
export function summarizeFrameWork({ cpuMs = [], gpuMs = [], c2dMs = [], targetHz = 60 } = {}) {
  const n = Math.min(cpuMs.length, gpuMs.length, c2dMs.length || cpuMs.length);
  if (n <= 0) {
    return {
      n: 0, fps: 0, min1sFps: 0, skips: 0,
      p50Ms: 0, p95Ms: 0, maxMs: 0,
      cpuP50Ms: 0, cpuP95Ms: 0, gpuP50Ms: 0, gpuP95Ms: 0, c2dP95Ms: 0,
    };
  }
  const beat = 1000 / (Number.isFinite(targetHz) && targetHz > 0 ? targetHz : 60);
  const cpus = new Array(n), gpus = new Array(n), c2ds = new Array(n), tots = new Array(n), effDts = new Array(n);
  let totalEffMs = 0, skips = 0;
  for (let i = 0; i < n; i++) {
    const c = Math.max(0, Number(cpuMs[i]) || 0);
    const g = Math.max(0, Number(gpuMs[i]) || 0);
    const d = Math.max(0, Number(c2dMs[i]) || 0);
    const tot = c + g + d;
    cpus[i] = c; gpus[i] = g; c2ds[i] = d; tots[i] = tot;
    const slot = frameSlotMs(tot, targetHz);
    effDts[i] = slot;
    totalEffMs += slot;
    skips += Math.max(0, Math.round(slot / beat) - 1);
  }
  const fps = totalEffMs > 0 ? (1000 * n) / totalEffMs : 0;
  const min1sFps = computeMin1sFps(effDts);
  return {
    n,
    fps: round1(fps),
    min1sFps: round1(min1sFps),
    skips,
    p50Ms: round2(quantile(tots, 0.5)),
    p95Ms: round2(quantile(tots, 0.95)),
    maxMs: round2(quantile(tots, 1)),
    cpuP50Ms: round2(quantile(cpus, 0.5)),
    cpuP95Ms: round2(quantile(cpus, 0.95)),
    gpuP50Ms: round2(quantile(gpus, 0.5)),
    gpuP95Ms: round2(quantile(gpus, 0.95)),
    c2dP95Ms: round2(quantile(c2ds, 0.95)),
  };
}

/** Check one measured case against laptop frame-rate floors and runtime hygiene. */
export function evaluateGateCase(sample, floors = DEFAULT_FLOORS) {
  const f = { ...DEFAULT_FLOORS, ...(floors || {}), ...(sample?.floors || {}) };
  const reasons = [];
  if (sample?.error) reasons.push(`error: ${sample.error}`);
  if (Array.isArray(sample?.said) && sample.said.length > 0) reasons.push(`console error: ${sample.said[0]}`);
  if (sample?.fault) reasons.push(sample.fault);
  if (!(sample?.n > 0)) reasons.push('no frames measured');
  if (sample?.moved === false) reasons.push('view did not move during test');
  if (Number.isFinite(sample?.fps) && sample.fps < f.minFps) {
    reasons.push(`fps ${sample.fps.toFixed(1)} < floor ${f.minFps}`);
  }
  if (Number.isFinite(sample?.min1sFps) && sample.min1sFps < f.min1sFps) {
    reasons.push(`min1sFps ${sample.min1sFps.toFixed(1)} < floor ${f.min1sFps}`);
  }
  if (Number.isFinite(f.maxP95Ms) && Number.isFinite(sample?.p95Ms) && sample.p95Ms > f.maxP95Ms) {
    reasons.push(`p95 ${sample.p95Ms.toFixed(2)} ms > budget ${f.maxP95Ms} ms`);
  }
  return { ...sample, pass: reasons.length === 0, reasons, floors: f };
}

/** Aggregate per-case verdicts into an overall gate report. */
export function evaluateGateReport(samples, floors = DEFAULT_FLOORS) {
  const cases = (samples || []).map((s) => evaluateGateCase(s, floors));
  const failures = cases.filter((c) => !c.pass);
  const fpsVals = cases.map((c) => c.fps).filter(Number.isFinite);
  const min1sVals = cases.map((c) => c.min1sFps).filter(Number.isFinite);
  const p95Vals = cases.map((c) => c.p95Ms).filter(Number.isFinite);
  return {
    ok: cases.length > 0 && failures.length === 0,
    total: cases.length,
    passed: cases.length - failures.length,
    failed: failures.length,
    worstFps: fpsVals.length ? Math.min(...fpsVals) : 0,
    worstMin1sFps: min1sVals.length ? Math.min(...min1sVals) : 0,
    maxP95Ms: p95Vals.length ? Math.max(...p95Vals) : 0,
    failures: failures.map((c) => ({ id: c.id, print: c.print, fps: c.fps, min1sFps: c.min1sFps, p95Ms: c.p95Ms, reasons: c.reasons })),
    cases,
  };
}

/** Filter LAPTOP_WEBKIT_CASES by comma-separated `--only` tokens (matching case id or print name). */
export function selectGateCases(onlyTokens = null, allCases = LAPTOP_WEBKIT_CASES) {
  if (!onlyTokens || !onlyTokens.length) return [...allCases];
  const want = new Set(onlyTokens.map((s) => String(s).trim().toLowerCase()).filter(Boolean));
  return allCases.filter((c) => want.has(c.id.toLowerCase()) || want.has(c.print.toLowerCase()));
}

/** Parse CLI arguments for webkit-fps-gate.mjs. */
export function parseGateArgs(argv = []) {
  const opt = {
    html: '',
    build: false,
    only: null,
    frames: 90,
    warmup: 24,
    minFps: DEFAULT_FLOORS.minFps,
    min1sFps: DEFAULT_FLOORS.min1sFps,
    maxP95Ms: DEFAULT_FLOORS.maxP95Ms,
    json: false,
    out: '',
  };
  const list = (t) => String(t || '').split(',').map((s) => s.trim()).filter(Boolean);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--html') opt.html = path.resolve(argv[++i] || '');
    else if (a === '--build') opt.build = true;
    else if (a === '--only') opt.only = list(argv[++i]);
    else if (a === '--frames') opt.frames = Math.max(30, Number(argv[++i]) || 90);
    else if (a === '--warmup') opt.warmup = Math.max(5, Number(argv[++i]) || 24);
    else if (a === '--min-fps') opt.minFps = Number(argv[++i]);
    else if (a === '--min-1s-fps') opt.min1sFps = Number(argv[++i]);
    else if (a === '--max-p95') opt.maxP95Ms = Number(argv[++i]);
    else if (a === '--json') opt.json = true;
    else if (a === '--out') opt.out = path.resolve(argv[++i] || '');
    else throw new Error(`unknown argument: ${a}`);
  }
  return opt;
}

const STEPPED_INIT_JS = `${paneReadyScript}(() => {
  const real = performance.now.bind(performance), later = window.setTimeout.bind(window);
  const gls = [], c2ds = [];
  const RawMC = window.MessageChannel;
  const W = (window.__w = { real, gls, c2ds, task: 0, tasks: 0, breathe: (ms) => new Promise((r) => { later(r, ms); }) });
  const origGC = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const c = origGC.call(this, kind, ...args);
    if (c && /webgl/i.test(String(kind)) && !gls.includes(c)) gls.push(c);
    if (c && kind === '2d' && !c2ds.includes(c)) c2ds.push(c);
    return c;
  };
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
          try { return fn.call(this, e); } finally { W.task += real() - t0; W.tasks++; }
        });
      },
    });
    return ch;
  };
  let now = 0, next = 1, rafs = [];
  const timers = new Map();
  const t0 = 1796000000000;
  performance.now = () => now;
  Date.now = () => t0 + now;
  window.requestAnimationFrame = (cb) => { const id = next++; rafs.push({ id, cb }); return id; };
  window.cancelAnimationFrame = (id) => { rafs = rafs.filter((r) => r.id !== id); };
  window.setTimeout = (cb, ms, ...a) => { const id = next++; timers.set(id, { at: now + Math.max(0, Number(ms) || 0), cb, a }); return id; };
  window.clearTimeout = (id) => { timers.delete(id); };
  window.setInterval = (cb, ms, ...a) => { const id = next++; const every = Math.max(1, Number(ms) || 0); timers.set(id, { at: now + every, cb, a, every }); return id; };
  window.clearInterval = (id) => { timers.delete(id); };
  const mine = new RawMC();
  let waiting = null;
  mine.port1.onmessage = () => { const w = waiting; waiting = null; if (w) w(); };
  const afterTasks = () => new Promise((r) => { waiting = r; mine.port2.postMessage(0); });
  const px = new Uint8Array(4);
  W.frame = async (before) => {
    W.task = 0; W.tasks = 0;
    const a = real();
    if (before) before();
    const end = now + 1000 / 60;
    for (let guard = 0; guard < 10000; guard++) {
      let id = null, t = null;
      for (const [k, v] of timers) if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; }
      if (!t) break;
      if (t.every) t.at += t.every; else timers.delete(id);
      now = Math.max(now, Math.min(end, t.at));
      try { if (typeof t.cb === 'function') t.cb(...t.a); } catch {}
    }
    now = end;
    const due = rafs; rafs = [];
    for (const r of due) { try { if (typeof r.cb === 'function') r.cb(now); } catch {} }
    const inF = real() - a;
    await afterTasks();
    await afterTasks();
    const b = real();
    for (const gl of W.gls) {
      try {
        if (gl && !gl.isContextLost() && gl.canvas && gl.canvas.width > 100 && !gl.canvas.hidden) {
          gl.finish();
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        }
      } catch {}
    }
    const gpu = real() - b;
    const c = real();
    for (const ctx of W.c2ds) {
      try {
        if (ctx && ctx.canvas && ctx.canvas.width > 200 && !ctx.canvas.hidden) ctx.getImageData(0, 0, 1, 1);
      } catch {}
    }
    return [inF + W.task, gpu, real() - c];
  };
})();`;

function serveSteppedHtml(htmlPath) {
  const raw = fs.readFileSync(htmlPath, 'utf8');
  const injected = /<head[^>]*>/i.test(raw)
    ? raw.replace(/<head([^>]*)>/i, '<head$1>\n<script src="/__webkit_gate_init.js"></script>\n')
    : `<script src="/__webkit_gate_init.js"></script>\n${raw}`;
  const headers = {
    'Cache-Control': 'no-store',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const p = new URL(req.url, 'http://127.0.0.1').pathname;
      if (p === '/__webkit_gate_init.js') {
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', ...headers });
        res.end(STEPPED_INIT_JS);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...headers });
      res.end(injected);
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, origin: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

async function runGateCase(page, baseUrl, spec, { frames = 90, warmup = 24 } = {}) {
  try {
    await page.goto(`${baseUrl}#${spec.hash}`);
    const raw = await page.evaluate(async ({ mode, frames: nFrames, warmup: nWarm }) => {
      const W = window.__w;
      for (let i = 0; i < 45; i++) {
        await W.frame();
        if (window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig) break;
      }
      const { lacks } = await window.__untilPictured({ frame: () => W.frame(), breathe: W.breathe, real: W.real });
      for (let i = 0; i < 15; i++) await W.frame();
      const O = window.orbiflow;
      const stage = document.getElementById('c2') || document.querySelector('#p2, .stage');
      const r = stage.getBoundingClientRect();
      const cx = r.left + r.width * 0.5, cy = r.top + r.height * 0.5;
      const rad = Math.min(r.width, r.height) * 0.25;
      const target = document.elementFromPoint(cx, cy) || stage;
      let angle = 0;
      const sendMove = (a) => target.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1,
        clientX: cx + rad * Math.cos(a), clientY: cy + rad * Math.sin(a),
      }));
      const sendWheel = () => target.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true, cancelable: true, clientX: cx, clientY: cy, deltaX: 28, deltaY: 12, deltaMode: 0,
      }));
      if (mode === 'play') {
        const b = document.getElementById('go2');
        if (b && !b.classList.contains('on')) b.click();
      } else if (mode === 'drag') {
        target.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1,
          clientX: cx + rad, clientY: cy,
        }));
      }
      for (let i = 0; i < nWarm; i++) {
        await W.frame(() => {
          if (mode === 'drag') { angle += 0.06; sendMove(angle); }
          else if (mode === 'wheel') sendWheel();
        });
      }
      const syncBefore = O.sync?.get?.()?.frames || 0;
      const hashBefore = location.hash;
      const cpuMs = [], gpuMs = [], c2dMs = [];
      for (let i = 0; i < nFrames; i++) {
        const [c, g, d] = await W.frame(() => {
          if (mode === 'drag') { angle += 0.06; sendMove(angle); }
          else if (mode === 'wheel') sendWheel();
        });
        cpuMs.push(c); gpuMs.push(g); c2dMs.push(d);
      }
      const syncAfter = O.sync?.get?.()?.frames || 0;
      const hashAfter = location.hash;
      const clk = O.clocks ? O.clocks() : {};
      const st = O.state ? O.state() : {};
      if (mode === 'drag') {
        target.dispatchEvent(new PointerEvent('pointerup', {
          bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 0,
          clientX: cx + rad * Math.cos(angle), clientY: cy + rad * Math.sin(angle),
        }));
      } else if (mode === 'play') {
        const b = document.getElementById('go2');
        if (b && b.classList.contains('on')) b.click();
      }
      return {
        coi: !!self.crossOriginIsolated,
        sig: st.sig || '',
        print: st.print || '',
        chart: st.chart || '',
        main: st.main || '',
        lacks,
        shutter: clk.shutter || '',
        moved: (syncAfter > syncBefore) || (hashAfter !== hashBefore) || !!clk.shutter,
        cpuMs, gpuMs, c2dMs,
      };
    }, { mode: spec.mode, frames, warmup });
    const said = await page.said();
    const summary = summarizeFrameWork({ cpuMs: raw.cpuMs, gpuMs: raw.gpuMs, c2dMs: raw.c2dMs });
    const asked = new URLSearchParams(spec.hash);
    return {
      id: spec.id,
      label: spec.label,
      print: raw.print || spec.print,
      chart: raw.chart || '',
      fault: pictureFault({ sig: asked.get('k'), print: spec.print, chart: asked.get('chart'), tab: 'pattern' }, raw),
      mode: spec.mode,
      shutter: raw.shutter,
      coi: raw.coi,
      moved: raw.moved,
      said,
      ...summary,
    };
  } catch (err) {
    return {
      id: spec.id,
      label: spec.label,
      print: spec.print,
      chart: '',
      mode: spec.mode,
      moved: false,
      said: [],
      n: 0, fps: 0, min1sFps: 0, skips: 0, p50Ms: 0, p95Ms: 0, maxMs: 0,
      error: String(err && err.message || err).slice(0, 200),
    };
  }
}

export async function runWebKitFpsGate(opt = {}) {
  const no = whyNoWebKit();
  if (no) throw new Error(`no WebKit here: ${no}`);
  let tmpHtml = '';
  let htmlPath = opt.html || path.join(ROOT, 'docs', 'index.html');
  if (opt.build) {
    tmpHtml = path.join(os.tmpdir(), `orbiflow-webkit-gate-${process.pid}.html`);
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build.mjs'), '--app', '--skip-gen', '--quiet', '--out', tmpHtml], { cwd: ROOT });
    htmlPath = tmpHtml;
  }
  const cases = selectGateCases(opt.only);
  const floors = {
    targetHz: 60,
    minFps: opt.minFps ?? DEFAULT_FLOORS.minFps,
    min1sFps: opt.min1sFps ?? DEFAULT_FLOORS.min1sFps,
    maxP95Ms: opt.maxP95Ms ?? DEFAULT_FLOORS.maxP95Ms,
  };
  const srv = await serveSteppedHtml(htmlPath);
  const device = pick('laptop')[0];
  const samples = [];
  try {
    const baseUrl = `${srv.origin}/index.html`;
    for (const spec of cases) {
      // Fresh WebKit view per case so 3410x2164 WebGL2 contexts never pile up in one WebContent process.
      const page = await openWebKit({ device, hosts: ['127.0.0.1'], patience: 90000 });       // (half a minute of it is for its programs)
      try {
        samples.push(await runGateCase(page, baseUrl, spec, { frames: opt.frames ?? 90, warmup: opt.warmup ?? 24 }));
      } finally {
        await page.close();
      }
    }
  } finally {
    srv.server.close();
    if (tmpHtml) { try { fs.unlinkSync(tmpHtml); } catch {} }
  }
  const report = evaluateGateReport(samples, floors);
  return { device: { id: device.id, viewport: device.viewport, dpr: device.dpr }, html: htmlPath, floors, ...report };
}

const isMain = !process.env.NODE_TEST_CONTEXT && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let opt;
  try { opt = parseGateArgs(process.argv.slice(2)); }
  catch (e) { console.error(e.message); process.exit(2); }
  if (whyNoWebKit()) { console.error(`no WebKit here: ${whyNoWebKit()}`); process.exit(2); }
  const report = await runWebKitFpsGate(opt);
  if (opt.out) {
    fs.mkdirSync(path.dirname(opt.out), { recursive: true });
    fs.writeFileSync(opt.out, JSON.stringify(report, null, 2) + '\n');
  }
  if (opt.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Laptop macOS WebKit FPS gate (${report.device.viewport.width}x${report.device.viewport.height}@${report.device.dpr}x; floor: fps>=${report.floors.minFps}, min1s>=${report.floors.min1sFps}, p95<=${report.floors.maxP95Ms}ms)`);
    for (const c of report.cases) {
      const tag = c.pass ? 'PASS' : 'FAIL';
      const detail = c.reasons.length ? ` | ${c.reasons.join('; ')}` : '';
      console.log(`  [${tag}] ${c.id.padEnd(26)} ${String(c.print).padEnd(8)} ${String(c.chart).padEnd(6)} | fps=${String(c.fps).padStart(5)} min1s=${String(c.min1sFps).padStart(5)} skips=${String(c.skips).padStart(3)} | p50=${String(c.p50Ms).padStart(5)} p95=${String(c.p95Ms).padStart(5)} max=${String(c.maxMs).padStart(5)}ms (cpu=${c.cpuP50Ms}/${c.cpuP95Ms} gpu=${c.gpuP50Ms}/${c.gpuP95Ms})${detail}`);
    }
    console.log(`Result: ${report.passed}/${report.total} passed (worst fps=${report.worstFps}, worst min1sFps=${report.worstMin1sFps}, max p95=${report.maxP95Ms} ms)`);
  }
  process.exit(report.ok ? 0 : 1);
}
