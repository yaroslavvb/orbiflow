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
//
// A run is refused, with its reason and no number, where the pane has not the picture it is to be timed with: its fluid, its
// figure or its programs are still to come after half a minute, or the page shows another print or chart than the trace says, or
// next to nothing (tools/lib/pane-ready.mjs has why). A refused trace has no row in `summaries`; `refused` says which and why.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveTraces } from './traces.mjs';
import { loadPlaywright, resolveChromeBin } from '../lib/playwright.mjs';
import { decodePng, comparePngBuffers } from '../lib/png.mjs';
import { scrubText } from './privacy.mjs';
import { extractBuildInfo } from './soj-schema.mjs';
import { pick as pickDevices } from '../lib/devices.mjs';
import { sourceAt } from '../lib/serve.mjs';
import { LEAST_PAINTED, paintedShare, paneReadyScript, pictureFault } from '../lib/pane-ready.mjs';

export const STEPPED_METRIC_VERSION = 'stepped-v2';
export const STEPPED_MEASUREMENT_MODE = 'stepped-owned-v2';
export const DEFAULT_STEP_MS = 1000 / 60;
export const DEFAULT_DEADLINE_MS = 5000;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, '../..');
const DEFAULT_HTML = path.join(PKG_ROOT, 'docs/index.html');

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

/** Start an ephemeral-port static server serving `htmlPath` at /index.html and the page's own source at /__src/ (src/perf.js has the trace player). */
export function startHtmlServer(htmlPath, port = 0) {
  const absHtml = path.resolve(htmlPath);
  if (!fs.existsSync(absHtml)) {
    throw new Error(`HTML file not found: ${absHtml}`);
  }
  const baseDir = path.dirname(absHtml);
  const htmlBuf = fs.readFileSync(absHtml);

  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (pathname === '/favicon.ico') {
      res.writeHead(204).end();
      return;
    }
    const source = sourceAt(pathname);
    if (source) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(source);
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

// (the PNG decoder and comparator the Picture Oracle uses are tools/lib/png.mjs's; test/perf.test.js takes them from here)
export { decodePng, comparePngBuffers };

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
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

// ---- Virtual clock, owned-callback timing & GPU sync init script (injected before page script runs) ----
//
// Self-contained so Playwright `ctx.addInitScript(virtualClockInitScript, opts)` and Node unit tests
// (`installSteppedClock(env, opts)`) run the exact same accounting and virtual clock implementation.
//
// Design invariants (T1 · Frame timing):
//   - Unmodified wall clock (`realNow`) costs elapsed work intervals; never driven by virtual time.
//   - Single virtual clock (`now`) drives performance.now, Date.now, rAF, timers, Event.timeStamp,
//     document.timeline.currentTime, and Web Animations (logging any unsupported animation clock).
//   - Owned callbacks across synchronous input, virtual rAF, scheduler.postTask, and MessageChannel
//     are tracked by frame ID, generation, and terminal state (done | cancelled | superseded).
//   - Outermost-interval reentrancy guard (depth 0->1 start, 1->0 charge once) eliminates double
//     counting across nested schedulers (e.g. postTask over MessageChannel) and inline input rescue.
//   - Unrelated tasks/messages, inter-task idle waits, and harness sentinels contribute 0 ms.
//   - Expired drain deadlines or missing expected draws invalidate the sample with pendingJobIds.
//   - GPU sync/readback (gl.finish + 1px readPixels) is recorded separately from stepped script time
//     and page draw script (orbiflow.perf.summary().scriptTotalMs).

export function virtualClockInitScript(opts = {}) {
  const cfg = opts && typeof opts === 'object' ? opts : {};
  const env = cfg.env || globalThis;
  const doc = ('document' in cfg) ? cfg.document : env.document;
  const rawPerf = env.performance;
  const origPerfNow = rawPerf && typeof rawPerf.now === 'function' ? rawPerf.now : null;
  const origPerfNowOwnDesc = rawPerf ? Object.getOwnPropertyDescriptor(rawPerf, 'now') : null;
  const realNow = typeof cfg.realNow === 'function'
    ? cfg.realNow
    : (origPerfNow
      ? origPerfNow.bind(rawPerf)
      : (env.Date && typeof env.Date.now === 'function' ? env.Date.now.bind(env.Date) : Date.now.bind(Date)));

  const prevPerfRealNow = env.__perfRealNow;
  const hadPerfRealNow = Object.prototype.hasOwnProperty.call(env, '__perfRealNow');
  // Expose real wall clock so src/perf.js measures real CPU & GPU time even on the virtual clock.
  env.__perfRealNow = realNow;

  const RawMC = env.MessageChannel;
  const rawScheduler = env.scheduler;
  const origPostTaskOwnDesc = rawScheduler ? Object.getOwnPropertyDescriptor(rawScheduler, 'postTask') : null;
  const rawPostTask = rawScheduler && typeof rawScheduler.postTask === 'function' ? rawScheduler.postTask : null;
  const rawSetTimeout = env.setTimeout;
  const rawClearTimeout = env.clearTimeout;
  const rawSetInterval = env.setInterval;
  const rawClearInterval = env.clearInterval;
  const rawRaf = env.requestAnimationFrame;
  const rawCaf = env.cancelAnimationFrame;
  const origDateNow = env.Date && typeof env.Date.now === 'function' ? env.Date.now : null;
  const origGetContext = env.HTMLCanvasElement && env.HTMLCanvasElement.prototype
    ? env.HTMLCanvasElement.prototype.getContext
    : null;
  const origEventTimeStampDesc = env.Event && env.Event.prototype
    ? Object.getOwnPropertyDescriptor(env.Event.prototype, 'timeStamp')
    : null;
  const protoMsgPortOnMsgDesc = env.MessagePort && env.MessagePort.prototype
    ? Object.getOwnPropertyDescriptor(env.MessagePort.prototype, 'onmessage')
    : null;

  const defaultStepMs = Number.isFinite(cfg.stepMs) && cfg.stepMs > 0
    ? cfg.stepMs
    : (Number.isFinite(cfg.hz) && cfg.hz > 0 ? 1000 / cfg.hz : 1000 / 60);
  const defaultDeadlineMs = Number.isFinite(cfg.deadlineMs) && cfg.deadlineMs >= 0 ? cfg.deadlineMs : 5000;
  const catchRafErrors = cfg.catchRafErrors !== false;
  const quietWarnings = !!cfg.quietWarnings;
  const t0 = Number.isFinite(cfg.epochMs) ? cfg.epochMs : 1796000000000;

  let now = Number.isFinite(cfg.startNowMs) ? cfg.startNowMs : 0;
  let nextHandle = 1;
  let rafs = [];
  const timers = new Map();
  const anims = new WeakMap();

  // ---- Clock attachment & explicit unsupported animation clock logging ----
  const unsupportedClocks = [];
  const unsupportedSet = new Set();
  const clockWarnings = [];
  function noteUnsupportedClock(clockName, reason) {
    const key = String(clockName || 'unknown');
    if (unsupportedSet.has(key)) return;
    unsupportedSet.add(key);
    const entry = { clock: key, reason: String(reason || 'not driven by virtual clock') };
    unsupportedClocks.push(entry);
    const msg = `[stepped-cost] unsupported animation clock "${entry.clock}": ${entry.reason}`;
    clockWarnings.push(msg);
    if (!quietWarnings && typeof console !== 'undefined' && typeof console.warn === 'function') {
      try { console.warn(msg); } catch { /* ignore */ }
    }
  }

  const clocks = {
    source: 'stepped-virtual-clock/v2',
    performanceNow: false,
    dateNow: false,
    raf: true,
    timers: true,
    eventTimeStamp: false,
    documentTimeline: false,
    webAnimations: !!(doc && typeof doc.getAnimations === 'function'),
    postTask: false,
    messageChannel: typeof RawMC === 'function',
    unsupported: unsupportedClocks,
    warnings: clockWarnings,
  };

  let timelinePatchedObj = null;
  let origTimelineOwnDesc = null;
  function attachDocumentTimeline(warnIfMissing = false) {
    if (!doc) return false;
    const tl = doc.timeline;
    if (!tl || typeof tl !== 'object') {
      if (warnIfMissing && typeof doc.createElement === 'function') {
        noteUnsupportedClock('document.timeline', 'document.timeline unavailable');
      }
      return false;
    }
    if (timelinePatchedObj === tl && clocks.documentTimeline) return true;
    try {
      origTimelineOwnDesc = Object.getOwnPropertyDescriptor(tl, 'currentTime');
      const virtualGetter = () => now;
      Object.defineProperty(tl, 'currentTime', {
        configurable: true,
        enumerable: true,
        get: virtualGetter,
      });
      const checkDesc = Object.getOwnPropertyDescriptor(tl, 'currentTime');
      if (checkDesc && checkDesc.get === virtualGetter && tl.currentTime === now) {
        timelinePatchedObj = tl;
        clocks.documentTimeline = true;
        return true;
      }
      noteUnsupportedClock('document.timeline.currentTime', 'getter did not reflect virtual clock');
    } catch (err) {
      noteUnsupportedClock('document.timeline.currentTime', (err && err.message) || 'Object.defineProperty failed');
    }
    clocks.documentTimeline = false;
    return false;
  }

  function readTimelineNow() {
    if (!doc || !doc.timeline) return null;
    try {
      const v = doc.timeline.currentTime;
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    } catch {
      return null;
    }
  }

  function readPerfDrawCount() {
    if (typeof cfg.getDrawCount === 'function') {
      try {
        const v = cfg.getDrawCount();
        return Number.isFinite(v) ? v : null;
      } catch {
        return null;
      }
    }
    try {
      const perfApi = env.orbiflow && env.orbiflow.perf;
      if (perfApi && typeof perfApi.summary === 'function') {
        const s = perfApi.summary(0);
        if (s && Number.isFinite(s.totalFrames)) return s.totalFrames;
      }
    } catch { /* ignore */ }
    return null;
  }

  // ---- Frame / job / outermost-interval owned accounting state ----
  let nextFrameId = 1;
  let nextJobId = 1;
  let nextGen = 1;

  let ownedDepth = 0;
  let currentOwnerFrameId = null;
  let entryRealStart = 0;
  let entryFrameId = null;
  let entryBucket = 'sync'; // 'sync' (inFrame) | 'async' (task)
  let enqueueSuppressDepth = 0;

  let activeStep = null;
  const stepsById = new Map();
  const jobsById = new Map();
  const stepOrder = [];
  const MAX_RETAINED_STEPS = 64;
  const lateCallbacks = [];
  const errors = [];
  const gls = [];

  function recordError(err, where) {
    const text = String((err && err.message) || err || 'unknown error');
    errors.push({ where: where || 'clock', message: text, frameId: activeStep ? activeStep.frameId : null });
    if (activeStep && !activeStep.closed) activeStep.errors.push(text);
  }

  function invalidateStep(step, reason) {
    if (!step) return;
    step.invalid = true;
    const r = String(reason || 'invalid');
    if (!step.invalidReasons.includes(r)) step.invalidReasons.push(r);
  }

  function notifyDrain(step) {
    if (!step || step.drainWaiters.length === 0) return;
    if (step.pendingJobs.size > 0 && !step.closed) return;
    const list = step.drainWaiters.slice();
    for (let i = 0; i < list.length; i++) {
      try { list[i](); } catch { /* ignore */ }
    }
  }

  function registerJob(frameId, transport, meta = {}) {
    const step = stepsById.get(frameId) || null;
    const job = {
      id: nextJobId++,
      frameId,
      generation: nextGen++,
      transport,
      priority: meta.priority || null,
      state: 'pending', // 'pending' | 'running' | 'done' | 'cancelled' | 'superseded'
      elapsedMs: 0,
      ran: false,
      late: !!(step && step.closed),
      error: null,
      lastEvent: null,
      createdRealMs: realNow(),
      startedRealMs: null,
      endedRealMs: null,
      cleanup: null,
    };
    jobsById.set(job.id, job);
    if (step) {
      step.jobs.push(job);
      step.schedulerPaths.add(transport);
      if (!step.closed) {
        step.pendingJobs.add(job);
      } else {
        step.lateCount++;
        lateCallbacks.push({
          jobId: job.id,
          frameId,
          transport,
          phase: 'enqueued-after-close',
          atRealMs: realNow(),
          activeFrameId: activeStep ? activeStep.frameId : null,
        });
      }
    }
    return job;
  }

  function finishJobTerminal(job, terminalState, err = null) {
    if (!job) return;
    if (job.state === 'done' || job.state === 'cancelled' || job.state === 'superseded') return;
    job.state = terminalState;
    job.endedRealMs = realNow();
    if (err !== null && err !== undefined) job.error = err;
    if (typeof job.cleanup === 'function') {
      const fn = job.cleanup;
      job.cleanup = null;
      try { fn(); } catch { /* ignore */ }
    }
    const step = stepsById.get(job.frameId);
    if (step) {
      step.pendingJobs.delete(job);
      if (terminalState === 'cancelled') step.cancelledCount++;
      else if (terminalState === 'superseded') step.supersededCount++;
      notifyDrain(step);
    }
  }

  function chargeInterval(frameId, bucket, dtMs) {
    if (!(dtMs >= 0)) return;
    const step = stepsById.get(frameId);
    if (!step) return;
    if (step.closed) {
      return;
    }
    if (bucket === 'sync') step.inFrameMs += dtMs;
    else step.taskMs += dtMs;
    step.steppedScriptMs = step.inFrameMs + step.taskMs;
  }

  function runInOwnedInterval(frameId, bucket, fn, thisArg, args) {
    const prevFrameId = currentOwnerFrameId;
    const isOutermost = ownedDepth === 0;
    if (isOutermost) {
      entryRealStart = realNow();
      entryFrameId = frameId;
      entryBucket = bucket;
    }
    ownedDepth++;
    currentOwnerFrameId = frameId;
    try {
      return args ? fn.apply(thisArg, args) : fn.call(thisArg);
    } finally {
      ownedDepth--;
      currentOwnerFrameId = prevFrameId;
      if (ownedDepth === 0) {
        const dt = Math.max(0, realNow() - entryRealStart);
        chargeInterval(entryFrameId, entryBucket, dt);
        entryFrameId = null;
      }
    }
  }

  function runOwnedJob(job, fn, thisArg, args, ev = null) {
    if (!job) return args ? fn.apply(thisArg, args) : fn.call(thisArg);
    if (job.state === 'cancelled') return undefined;
    if (job.state === 'superseded') {
      // Stale superseded callback still runs original (e.g. ahead.js no-op) without double-charging.
      return args ? fn.apply(thisArg, args) : fn.call(thisArg);
    }
    const step = stepsById.get(job.frameId);
    const isLate = !!(step && step.closed);
    if (isLate) {
      job.late = true;
      job.ran = true;
      job.startedRealMs = realNow();
      if (step) step.lateCount++;
      lateCallbacks.push({
        jobId: job.id,
        frameId: job.frameId,
        transport: job.transport,
        phase: 'executed-after-close',
        atRealMs: job.startedRealMs,
        activeFrameId: activeStep ? activeStep.frameId : null,
      });
      // Execute preserving receiver/args/return/exceptions; attribute ownerFrameId to closed step so
      // child spawns also stay late and NEVER contaminate the active step!
      const prevFrameId = currentOwnerFrameId;
      currentOwnerFrameId = job.frameId;
      let thrown = null;
      try {
        return args ? fn.apply(thisArg, args) : fn.call(thisArg);
      } catch (err) {
        thrown = err;
        throw err;
      } finally {
        currentOwnerFrameId = prevFrameId;
        job.elapsedMs = Math.max(0, realNow() - job.startedRealMs);
        finishJobTerminal(job, 'done', thrown);
      }
    }

    job.state = 'running';
    job.ran = true;
    job.lastEvent = ev;
    job.startedRealMs = realNow();
    if (step) {
      step.taskCount++;
      if (job.transport === 'postTask') step.postTaskCount++;
      else if (job.transport === 'messageChannel') step.channelCount++;
    }
    let thrown = null;
    try {
      return runInOwnedInterval(job.frameId, 'async', fn, thisArg, args);
    } catch (err) {
      thrown = err;
      throw err;
    } finally {
      job.elapsedMs = Math.max(0, realNow() - job.startedRealMs);
      finishJobTerminal(job, 'done', thrown);
    }
  }

  function runOwnedMessageListener(job, fn, thisArg, args, ev, eventJobs) {
    if (!job) {
      // Unrelated / unowned MessageChannel delivery: charge 0 ms, run original cleanly.
      return fn.apply(thisArg, args);
    }
    if (job.state === 'cancelled') return undefined;
    if (job.state === 'superseded') {
      return fn.apply(thisArg, args);
    }
    if (job.state === 'pending') {
      return runOwnedJob(job, fn, thisArg, args, ev);
    }
    // Second listener attached to the exact same MessageEvent already started by the first listener.
    if (ev && eventJobs && eventJobs.get(ev) === job && job.lastEvent === ev) {
      const step = stepsById.get(job.frameId);
      if (step && step.closed) return fn.apply(thisArg, args);
      return runInOwnedInterval(job.frameId, 'async', fn, thisArg, args);
    }
    return fn.apply(thisArg, args);
  }

  // ---- WebGL context capture for separate GPU synchronization timing ----
  if (origGetContext) {
    env.HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      const c = origGetContext.call(this, kind, ...args);
      if (c && /webgl/i.test(String(kind)) && !gls.includes(c)) {
        gls.push(c);
      }
      return c;
    };
  }

  // ---- The card, which goes by the machine's time and not by this clock. A frame lasts until it is through with what the frame gave it, and a
  // program is there by the frame after the one it was begun in, as on a screen: the page asks for both once a frame, and so has them after
  // as many frames on every machine (tools/lib/frames.mjs has had the same since Wed 23 Dec 2026). Nothing of the wait is timed.
  const GL2 = env.WebGL2RenderingContext ? env.WebGL2RenderingContext.prototype : null;
  const origCard = GL2 ? { linkProgram: GL2.linkProgram, deleteProgram: GL2.deleteProgram, fenceSync: GL2.fenceSync } : null;
  // (what the clock itself asks of the card goes past whoever counts what the page asks of it, tools/lib/frame-count.mjs)
  const asks = Object.fromEntries((GL2 ? ['isContextLost', 'isSync', 'getSyncParameter', 'getExtension', 'getProgramParameter'] : []).map((k) => { const f = GL2[k]; return [k, (gl, ...a) => f.apply(gl, a)]; }));
  const linking = new Map(), fences = [];
  if (GL2) {
    GL2.linkProgram = function (p) { linking.set(p, this); return origCard.linkProgram.call(this, p); };
    GL2.deleteProgram = function (p) { linking.delete(p); return origCard.deleteProgram.call(this, p); };
    GL2.fenceSync = function (...a) { const sync = origCard.fenceSync.apply(this, a); if (sync) fences.push([this, sync]); return sync; };
  }
  const breathe = (ms) => new Promise((r) => { rawSetTimeout.call(env, r, ms); });
  let tickPort = null, ticked = null;
  /** One task of the browser's later: what the card has done is told between two of them. */
  const tick = () => new Promise((r) => {
    if (!tickPort) { const ch = new RawMC(); ch.port1.onmessage = () => { const f = ticked; ticked = null; if (f) f(); }; tickPort = ch.port2; }
    ticked = r; tickPort.postMessage(0);
  });
  async function cardThrough(limitMs = 20000) {
    const until = realNow() + limitMs;
    for (const [gl, sync] of fences.splice(0)) while (realNow() < until && !asks.isContextLost(gl) && asks.isSync(gl, sync) && asks.getSyncParameter(gl, sync, gl.SYNC_STATUS) !== gl.SIGNALED) await tick();
    for (const [p, gl] of [...linking]) {
      const ext = asks.getExtension(gl, 'KHR_parallel_shader_compile');
      while (ext && realNow() < until && !asks.isContextLost(gl) && linking.has(p) && !asks.getProgramParameter(gl, p, ext.COMPLETION_STATUS_KHR)) await breathe(1);
      linking.delete(p);
    }
  }

  // ---- Instrument MessageChannel (owned FIFO token propagation, preserving receiver/args/return/exceptions) ----
  if (typeof RawMC === 'function') {
    const WrappedMessageChannel = function MessageChannel() {
      const ch = new RawMC();
      const q1 = [];
      const q2 = [];
      const eventJobs1 = new WeakMap();
      const eventJobs2 = new WeakMap();

      function wrapPort(port, myQueue, peerQueue, eventJobs) {
        if (!port || (typeof port !== 'object' && typeof port !== 'function')) return;
        const origPostMessage = typeof port.postMessage === 'function' ? port.postMessage : null;
        if (origPostMessage) {
          const wrappedPostMessage = function postMessage(...args) {
            let job = null;
            if (currentOwnerFrameId !== null && enqueueSuppressDepth === 0) {
              job = registerJob(currentOwnerFrameId, 'messageChannel', {});
            }
            peerQueue.push(job);
            try {
              return origPostMessage.apply(this, args);
            } catch (err) {
              const idx = peerQueue.lastIndexOf(job);
              if (idx >= 0) peerQueue.splice(idx, 1);
              if (job) finishJobTerminal(job, 'cancelled', err);
              throw err;
            }
          };
          try {
            Object.defineProperty(port, 'postMessage', {
              value: wrappedPostMessage,
              configurable: true,
              writable: true,
            });
          } catch {
            port.postMessage = wrappedPostMessage;
          }
        }

        function resolveMessageJob(ev) {
          if (ev && typeof ev === 'object') {
            if (eventJobs.has(ev)) return eventJobs.get(ev);
            const job = myQueue.length ? myQueue.shift() : null;
            eventJobs.set(ev, job);
            return job;
          }
          return myQueue.length ? myQueue.shift() : null;
        }

        const isNativePort = !!(
          protoMsgPortOnMsgDesc &&
          typeof protoMsgPortOnMsgDesc.set === 'function' &&
          typeof env.MessagePort === 'function' &&
          port instanceof env.MessagePort
        );

        if (isNativePort) {
          let rawHandler = null;
          Object.defineProperty(port, 'onmessage', {
            configurable: true,
            enumerable: true,
            get() { return rawHandler; },
            set(fn) {
              rawHandler = typeof fn === 'function' ? fn : null;
              if (typeof fn !== 'function') {
                protoMsgPortOnMsgDesc.set.call(port, fn);
                return;
              }
              protoMsgPortOnMsgDesc.set.call(port, function (e) {
                const job = resolveMessageJob(e);
                return runOwnedMessageListener(job, fn, this, arguments, e, eventJobs);
              });
            },
          });
        } else {
          // Plain/fake MessagePort in tests: fake implementations invoke port.onmessage(...) via getter!
          const makeWrapped = (fn) => function (e) {
            const job = resolveMessageJob(e);
            return runOwnedMessageListener(job, fn, this, arguments, e, eventJobs);
          };
          let wrappedHandler = typeof port.onmessage === 'function' ? makeWrapped(port.onmessage) : port.onmessage;
          try {
            Object.defineProperty(port, 'onmessage', {
              configurable: true,
              enumerable: true,
              get() { return wrappedHandler; },
              set(fn) {
                wrappedHandler = typeof fn === 'function' ? makeWrapped(fn) : fn;
              },
            });
          } catch { /* non-configurable fake port */ }
        }

        if (typeof port.addEventListener === 'function') {
          const origAdd = port.addEventListener;
          const origRemove = typeof port.removeEventListener === 'function' ? port.removeEventListener : null;
          const listenerWrappers = new Map();
          const wrappedAdd = function addEventListener(type, listener, options) {
            if (type === 'message' && (typeof listener === 'function' || (listener && typeof listener.handleEvent === 'function'))) {
              let wrapped = listenerWrappers.get(listener);
              if (!wrapped) {
                wrapped = function (e) {
                  const job = resolveMessageJob(e);
                  const fn = typeof listener === 'function' ? listener : listener.handleEvent;
                  const receiver = typeof listener === 'function' ? this : listener;
                  return runOwnedMessageListener(job, fn, receiver, arguments, e, eventJobs);
                };
                listenerWrappers.set(listener, wrapped);
              }
              return origAdd.call(this, type, wrapped, options);
            }
            return origAdd.apply(this, arguments);
          };
          const wrappedRemove = origRemove ? function removeEventListener(type, listener, options) {
            if (type === 'message' && listenerWrappers.has(listener)) {
              const wrapped = listenerWrappers.get(listener);
              return origRemove.call(this, type, wrapped, options);
            }
            return origRemove.apply(this, arguments);
          } : null;
          try {
            Object.defineProperty(port, 'addEventListener', { value: wrappedAdd, configurable: true, writable: true });
            if (wrappedRemove) {
              Object.defineProperty(port, 'removeEventListener', { value: wrappedRemove, configurable: true, writable: true });
            }
          } catch {
            port.addEventListener = wrappedAdd;
            if (wrappedRemove) port.removeEventListener = wrappedRemove;
          }
        }

        if (typeof port.close === 'function') {
          const origClose = port.close;
          const wrappedClose = function close(...args) {
            while (myQueue.length) {
              const pending = myQueue.shift();
              if (pending && pending.state === 'pending') finishJobTerminal(pending, 'cancelled');
            }
            while (peerQueue.length) {
              const pending = peerQueue.shift();
              if (pending && pending.state === 'pending') finishJobTerminal(pending, 'cancelled');
            }
            return origClose.apply(this, args);
          };
          try {
            Object.defineProperty(port, 'close', { value: wrappedClose, configurable: true, writable: true });
          } catch {
            port.close = wrappedClose;
          }
        }
      }

      wrapPort(ch.port1, q1, q2, eventJobs1);
      wrapPort(ch.port2, q2, q1, eventJobs2);
      return ch;
    };
    env.MessageChannel = WrappedMessageChannel;
  }

  // ---- Instrument scheduler.postTask (preserving receiver, args, return, priority, abort, exceptions) ----
  let postTaskPatchedTarget = null;
  let origProtoPostTaskDesc = null;
  if (rawScheduler && rawPostTask) {
    const wrappedPostTask = function postTask(callback, options) {
      if (typeof callback !== 'function') {
        return rawPostTask.apply(this, arguments);
      }
      const callArgs = Array.from(arguments);
      const ownerFrameId = enqueueSuppressDepth === 0 ? currentOwnerFrameId : null;
      if (ownerFrameId === null) {
        // Unowned / unrelated postTask: preserve semantics completely and charge 0 ms.
        enqueueSuppressDepth++;
        try {
          return rawPostTask.apply(this, callArgs);
        } finally {
          enqueueSuppressDepth--;
        }
      }

      const priority = options && typeof options === 'object' ? (options.priority || null) : null;
      const signal = options && typeof options === 'object' ? options.signal : null;
      const job = registerJob(ownerFrameId, 'postTask', { priority, signal });

      if (signal && signal.aborted) {
        finishJobTerminal(job, 'cancelled', signal.reason);
        enqueueSuppressDepth++;
        try {
          return rawPostTask.apply(this, callArgs);
        } finally {
          enqueueSuppressDepth--;
        }
      }

      if (signal && typeof signal.addEventListener === 'function') {
        const onAbort = () => {
          if (job.state === 'pending') {
            finishJobTerminal(job, 'cancelled', signal.reason);
          }
        };
        signal.addEventListener('abort', onAbort, { once: true });
        job.cleanup = () => {
          try { signal.removeEventListener('abort', onAbort); } catch { /* ignore */ }
        };
      }

      callArgs[0] = function wrappedPostTaskCallback() {
        return runOwnedJob(job, callback, this, arguments);
      };

      let promise;
      enqueueSuppressDepth++;
      try {
        promise = rawPostTask.apply(this, callArgs);
      } catch (err) {
        finishJobTerminal(job, 'cancelled', err);
        throw err;
      } finally {
        enqueueSuppressDepth--;
      }

      if (promise && typeof promise.then === 'function') {
        // Observe async rejection (e.g. abort or bad options) without altering the returned Promise.
        promise.then(undefined, (err) => {
          if (job.state === 'pending') {
            finishJobTerminal(job, 'cancelled', err);
          }
        });
      }
      return promise;
    };

    try {
      Object.defineProperty(rawScheduler, 'postTask', {
        value: wrappedPostTask,
        configurable: true,
        writable: true,
      });
      if (rawScheduler.postTask === wrappedPostTask) {
        postTaskPatchedTarget = 'instance';
        clocks.postTask = true;
      }
    } catch { /* try prototype */ }
    if (!clocks.postTask) {
      const proto = Object.getPrototypeOf(rawScheduler);
      if (proto) {
        try {
          origProtoPostTaskDesc = Object.getOwnPropertyDescriptor(proto, 'postTask');
          Object.defineProperty(proto, 'postTask', {
            value: wrappedPostTask,
            configurable: true,
            writable: true,
          });
          if (rawScheduler.postTask === wrappedPostTask) {
            postTaskPatchedTarget = 'prototype';
            clocks.postTask = true;
          }
        } catch { /* ignore */ }
      }
    }
  }

  // ---- Install single virtual simulation clock across performance.now, Date.now, Event.timeStamp, document.timeline, rAF, timers ----
  if (rawPerf) {
    try {
      Object.defineProperty(rawPerf, 'now', {
        value: () => now,
        configurable: true,
        writable: true,
      });
      clocks.performanceNow = rawPerf.now() === now;
    } catch {
      try {
        rawPerf.now = () => now;
        clocks.performanceNow = rawPerf.now() === now;
      } catch {
        clocks.performanceNow = false;
      }
    }
  }
  if (env.Date && origDateNow) {
    env.Date.now = () => t0 + now;
    clocks.dateNow = true;
  }

  const eventStamps = new WeakMap();
  if (origEventTimeStampDesc && origEventTimeStampDesc.configurable && typeof origEventTimeStampDesc.get === 'function') {
    try {
      Object.defineProperty(env.Event.prototype, 'timeStamp', {
        configurable: true,
        enumerable: origEventTimeStampDesc.enumerable,
        get() {
          if (this && typeof this === 'object') {
            if (!eventStamps.has(this)) eventStamps.set(this, now);
            return eventStamps.get(this);
          }
          return origEventTimeStampDesc.get.call(this);
        },
      });
      clocks.eventTimeStamp = true;
    } catch {
      clocks.eventTimeStamp = false;
    }
  }

  attachDocumentTimeline(false);

  env.requestAnimationFrame = (cb) => {
    const id = nextHandle++;
    rafs.push({ id, cb });
    return id;
  };
  env.cancelAnimationFrame = (id) => {
    rafs = rafs.filter((r) => r.id !== id);
  };
  env.setTimeout = (cb, ms, ...a) => {
    const id = nextHandle++;
    timers.set(id, { at: now + Math.max(0, Number(ms) || 0), cb, a });
    return id;
  };
  env.clearTimeout = (id) => { timers.delete(id); };
  env.setInterval = (cb, ms, ...a) => {
    const id = nextHandle++;
    const every = Math.max(1, Number(ms) || 0);
    timers.set(id, { at: now + every, cb, a, every });
    return id;
  };
  env.clearInterval = (id) => { timers.delete(id); };

  const runCallback = (f, args, where) => {
    if (typeof f !== 'function') return;
    if (!catchRafErrors) {
      f(...args);
      return;
    }
    try {
      f(...args);
    } catch (e) {
      recordError(e, where);
      if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error('stepped clock: ' + (e && e.message));
      }
    }
  };

  function advance(ms) {
    attachDocumentTimeline(true);
    const dt = Number.isFinite(ms) ? ms : defaultStepMs;
    const end = now + dt;
    const step = activeStep && !activeStep.closed ? activeStep : null;

    const runDue = () => {
      for (let guard = 0; guard < 10000; guard++) {
        let id = null;
        let t = null;
        for (const [k, v] of timers) {
          if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; }
        }
        if (!t) break;
        now = Math.max(now, Math.min(end, t.at));
        if (t.every) t.at += t.every;
        else timers.delete(id);
        runCallback(t.cb, t.a, 'timer');
      }
      now = end;
      const due = rafs;
      rafs = [];
      for (let i = 0; i < due.length; i++) {
        if (step) {
          step.rafCount++;
          step.schedulerPaths.add('raf');
        }
        runCallback(due[i].cb, [now], 'raf');
      }
    };

    if (step) {
      runInOwnedInterval(step.frameId, 'sync', runDue);
    } else {
      runDue();
    }

    // Harness housekeeping outside owned interval: sync Web/CSS animations to virtual `now`
    // and explicitly log any animation backed by an unsupported timeline.
    if (doc && typeof doc.getAnimations === 'function') {
      clocks.webAnimations = true;
      for (const a of doc.getAnimations()) {
        if (a && a.timeline && doc.timeline && a.timeline !== doc.timeline) {
          const tlName = (a.timeline.constructor && a.timeline.constructor.name) || 'custom-timeline';
          noteUnsupportedClock(tlName, 'animation timeline is not document.timeline');
          continue;
        }
        if (!anims.has(a)) anims.set(a, now);
        try {
          a.pause();
          a.currentTime = now - anims.get(a);
        } catch (err) {
          noteUnsupportedClock('webAnimation', (err && err.message) || 'unholdable animation');
        }
      }
    }
  }

  function pruneOldSteps() {
    while (stepOrder.length > MAX_RETAINED_STEPS) {
      const oldId = stepOrder.shift();
      const oldStep = stepsById.get(oldId);
      if (oldStep && oldStep.pendingJobs.size === 0) {
        for (let i = 0; i < oldStep.jobs.length; i++) jobsById.delete(oldStep.jobs[i].id);
        stepsById.delete(oldId);
      }
    }
  }

  function beginStep(stepOpts = {}) {
    attachDocumentTimeline(true);
    const sCfg = stepOpts && typeof stepOpts === 'object' ? stepOpts : {};
    const stepMs = Number.isFinite(sCfg.stepMs) && sCfg.stepMs > 0 ? sCfg.stepMs : defaultStepMs;
    const deadlineMs = Number.isFinite(sCfg.deadlineMs) && sCfg.deadlineMs >= 0 ? sCfg.deadlineMs : defaultDeadlineMs;
    const frameId = nextFrameId++;
    const step = {
      frameId,
      stepMs,
      deadlineMs,
      expectDraw: !!sCfg.expectDraw,
      closed: false,
      inFrameMs: 0,
      taskMs: 0,
      steppedScriptMs: 0,
      gpuSyncMs: 0,
      taskCount: 0,
      postTaskCount: 0,
      channelCount: 0,
      rafCount: 0,
      inputCount: 0,
      cancelledCount: 0,
      supersededCount: 0,
      lateCount: 0,
      jobs: [],
      pendingJobs: new Set(),
      schedulerPaths: new Set(),
      virtualStartMs: now,
      virtualEndMs: now,
      timelineStartMs: readTimelineNow(),
      timelineEndMs: null,
      timelineDeltaMs: null,
      timelineDriftMs: null,
      perfDrawsStart: readPerfDrawCount(),
      perfDrawsEnd: null,
      perfDraws: null,
      drawObserved: false,
      invalid: false,
      invalidReasons: [],
      pendingJobIds: [],
      errors: [],
      drainWaiters: [],
    };
    activeStep = step;
    stepsById.set(frameId, step);
    stepOrder.push(frameId);
    pruneOldSteps();
    return step;
  }

  function runOwned(stage, fn) {
    if (typeof fn !== 'function') return undefined;
    const step = activeStep && !activeStep.closed ? activeStep : null;
    if (!step) return fn();
    if (stage === 'input') {
      step.inputCount++;
      step.schedulerPaths.add('input');
    } else if (stage) {
      step.schedulerPaths.add(String(stage));
    }
    const bucket = (stage === 'task' || stage === 'postTask' || stage === 'messageChannel') ? 'async' : 'sync';
    return runInOwnedInterval(step.frameId, bucket, fn);
  }

  async function drain(drainOpts = {}) {
    const step = activeStep;
    if (!step || step.closed) return { ok: true, timedOut: false, pendingJobIds: [] };
    const dCfg = drainOpts && typeof drainOpts === 'object' ? drainOpts : {};
    const limitMs = Number.isFinite(dCfg.deadlineMs) && dCfg.deadlineMs >= 0 ? dCfg.deadlineMs : step.deadlineMs;
    const drainStart = realNow();
    const onDrainTick = typeof dCfg.onDrainTick === 'function'
      ? dCfg.onDrainTick
      : (typeof cfg.onDrainTick === 'function' ? cfg.onDrainTick : null);

    // Yield one microtask so microtasks enqueued during input/rAF can schedule owned jobs.
    await Promise.resolve();

    if (onDrainTick) {
      let guard = 0;
      while (!step.closed && step.pendingJobs.size > 0 && guard++ < 100000) {
        if (realNow() - drainStart >= limitMs) break;
        const progressed = await onDrainTick(step);
        await Promise.resolve();
        if (progressed === false && step.pendingJobs.size > 0) break;
      }
    }

    if (!step.closed && step.pendingJobs.size > 0 && (realNow() - drainStart) < limitMs) {
      await new Promise((resolve) => {
        let settled = false;
        let timerId = null;
        const scheduleDeadline = typeof dCfg.scheduleDeadline === 'function'
          ? dCfg.scheduleDeadline
          : (typeof cfg.scheduleDeadline === 'function'
            ? cfg.scheduleDeadline
            : (typeof rawSetTimeout === 'function' ? (fn, ms) => rawSetTimeout.call(env, fn, ms) : null));
        const clearDeadline = typeof dCfg.clearDeadline === 'function'
          ? dCfg.clearDeadline
          : (typeof cfg.clearDeadline === 'function'
            ? cfg.clearDeadline
            : (typeof rawClearTimeout === 'function' ? (id) => rawClearTimeout.call(env, id) : null));

        const finish = () => {
          if (settled) return;
          settled = true;
          const idx = step.drainWaiters.indexOf(check);
          if (idx >= 0) step.drainWaiters.splice(idx, 1);
          if (timerId !== null && typeof clearDeadline === 'function') {
            try { clearDeadline(timerId); } catch { /* ignore */ }
            timerId = null;
          }
          resolve();
        };

        const check = () => {
          if (settled) return;
          if (step.closed || step.pendingJobs.size === 0) {
            Promise.resolve().then(() => {
              if (!settled && (step.closed || step.pendingJobs.size === 0)) finish();
            });
          }
        };

        step.drainWaiters.push(check);
        const remaining = Math.max(0, limitMs - (realNow() - drainStart));
        if (typeof scheduleDeadline === 'function') {
          timerId = scheduleDeadline(() => {
            timerId = null;
            finish();
          }, remaining);
        } else {
          finish();
        }
        check();
      });
    }

    if (!step.closed && step.pendingJobs.size > 0) {
      const pendingIds = [];
      for (const j of step.pendingJobs) pendingIds.push(j.id);
      step.pendingJobIds = pendingIds;
      invalidateStep(step, 'deadline-expired');
      return { ok: false, timedOut: true, pendingJobIds: pendingIds };
    }
    return { ok: true, timedOut: false, pendingJobIds: [] };
  }

  const px = new Uint8Array(4);
  function syncGpu() {
    if (!gls.length) return 0;
    const b = realNow();
    for (let i = 0; i < gls.length; i++) {
      const gl = gls[i];
      try {
        if (gl && (!gl.isContextLost || !gl.isContextLost())) {
          if (typeof gl.finish === 'function') gl.finish();
          if (typeof gl.readPixels === 'function') {
            gl.readPixels(0, 0, 1, 1, gl.RGBA ?? 0x1908, gl.UNSIGNED_BYTE ?? 0x1401, px);
          }
        }
      } catch { /* context lost or readback blocked */ }
    }
    return Math.max(0, realNow() - b);
  }

  function endStep() {
    const step = activeStep;
    if (!step) return null;
    if (step.closed) return step;

    step.virtualEndMs = now;
    step.virtualDeltaMs = step.virtualEndMs - step.virtualStartMs;
    step.timelineEndMs = readTimelineNow();
    if (step.timelineStartMs !== null && step.timelineEndMs !== null) {
      step.timelineDeltaMs = step.timelineEndMs - step.timelineStartMs;
      step.timelineDriftMs = Math.abs(step.timelineDeltaMs - step.virtualDeltaMs);
      if (clocks.documentTimeline && step.timelineDriftMs > 1e-2) {
        invalidateStep(step, 'timeline-phase-drift');
      }
    }

    step.perfDrawsEnd = readPerfDrawCount();
    if (step.perfDrawsStart !== null && step.perfDrawsEnd !== null) {
      step.perfDraws = step.perfDrawsEnd - step.perfDrawsStart;
    }

    if (step.pendingJobs.size > 0) {
      const pendingIds = [];
      for (const j of step.pendingJobs) pendingIds.push(j.id);
      step.pendingJobIds = pendingIds;
      invalidateStep(step, 'pending-jobs-at-end');
    }

    if (step.expectDraw) {
      const drew = step.perfDraws !== null
        ? step.perfDraws > 0
        : (step.drawObserved || step.taskCount > 0 || step.rafCount > 0);
      if (!drew) {
        invalidateStep(step, 'missing-expected-draw');
      }
    }

    step.steppedScriptMs = step.inFrameMs + step.taskMs;
    step.valid = !step.invalid;
    step.invalidReason = step.invalidReasons.length ? step.invalidReasons[0] : null;
    step.closed = true;
    step.drainWaiters.length = 0;
    if (activeStep === step) activeStep = null;
    W.lastStep = step;
    W.task = step.taskMs;
    W.tasks = step.taskCount;
    return step;
  }

  function toCompactStepMeta(step) {
    return {
      frameId: step.frameId,
      steppedScriptMs: step.steppedScriptMs,
      inFrameMs: step.inFrameMs,
      taskMs: step.taskMs,
      gpuSyncMs: step.gpuSyncMs,
      taskCount: step.taskCount,
      postTaskCount: step.postTaskCount,
      channelCount: step.channelCount,
      rafCount: step.rafCount,
      inputCount: step.inputCount,
      cancelledCount: step.cancelledCount,
      supersededCount: step.supersededCount,
      lateCount: step.lateCount,
      schedulerPaths: Array.from(step.schedulerPaths),
      virtualDeltaMs: step.virtualDeltaMs,
      timelineStartMs: step.timelineStartMs,
      timelineEndMs: step.timelineEndMs,
      timelineDeltaMs: step.timelineDeltaMs,
      timelineDriftMs: step.timelineDriftMs,
      perfDraws: step.perfDraws,
      valid: step.valid,
      invalid: step.invalid,
      invalidReason: step.invalidReason,
      invalidReasons: step.invalidReasons.slice(),
      pendingJobIds: step.pendingJobIds.slice(),
    };
  }

  async function frame(before, frameOpts = {}) {
    const fCfg = frameOpts && typeof frameOpts === 'object' ? frameOpts : {};
    const step = beginStep(fCfg);
    if (typeof before === 'function') {
      runOwned('input', before);
    }
    advance(step.stepMs);
    if (typeof fCfg.afterAdvance === 'function') {
      runOwned('input', fCfg.afterAdvance);
    }
    await drain({
      deadlineMs: step.deadlineMs,
      onDrainTick: fCfg.onDrainTick,
      scheduleDeadline: fCfg.scheduleDeadline,
      clearDeadline: fCfg.clearDeadline,
    });
    step.gpuSyncMs = fCfg.skipGpuSync ? 0 : syncGpu();
    const done = endStep();
    if (fences.length || linking.size) await cardThrough();
    return [done.inFrameMs, done.taskMs, done.gpuSyncMs, done.taskCount, toCompactStepMeta(done)];
  }

  function restore() {
    if (hadPerfRealNow) env.__perfRealNow = prevPerfRealNow;
    else delete env.__perfRealNow;

    if (rawPerf) {
      try {
        if (origPerfNowOwnDesc) Object.defineProperty(rawPerf, 'now', origPerfNowOwnDesc);
        else delete rawPerf.now;
      } catch {
        if (origPerfNow) {
          try { rawPerf.now = origPerfNow; } catch { /* ignore */ }
        }
      }
    }
    if (env.Date && origDateNow) env.Date.now = origDateNow;
    if (origEventTimeStampDesc && env.Event && env.Event.prototype) {
      try { Object.defineProperty(env.Event.prototype, 'timeStamp', origEventTimeStampDesc); } catch { /* ignore */ }
    }
    if (timelinePatchedObj) {
      try {
        if (origTimelineOwnDesc) Object.defineProperty(timelinePatchedObj, 'currentTime', origTimelineOwnDesc);
        else delete timelinePatchedObj.currentTime;
      } catch { /* ignore */ }
      timelinePatchedObj = null;
    }
    if (origGetContext && env.HTMLCanvasElement && env.HTMLCanvasElement.prototype) {
      env.HTMLCanvasElement.prototype.getContext = origGetContext;
    }
    if (GL2) Object.assign(GL2, origCard);
    if (typeof RawMC === 'function') env.MessageChannel = RawMC;
    if (rawScheduler && postTaskPatchedTarget === 'instance') {
      try {
        if (origPostTaskOwnDesc) Object.defineProperty(rawScheduler, 'postTask', origPostTaskOwnDesc);
        else delete rawScheduler.postTask;
      } catch {
        if (rawPostTask) {
          try { rawScheduler.postTask = rawPostTask; } catch { /* ignore */ }
        }
      }
    } else if (rawScheduler && postTaskPatchedTarget === 'prototype') {
      const proto = Object.getPrototypeOf(rawScheduler);
      if (proto && origProtoPostTaskDesc) {
        try { Object.defineProperty(proto, 'postTask', origProtoPostTaskDesc); } catch { /* ignore */ }
      }
    }
    if (rawRaf !== undefined) env.requestAnimationFrame = rawRaf; else delete env.requestAnimationFrame;
    if (rawCaf !== undefined) env.cancelAnimationFrame = rawCaf; else delete env.cancelAnimationFrame;
    if (rawSetTimeout !== undefined) env.setTimeout = rawSetTimeout; else delete env.setTimeout;
    if (rawClearTimeout !== undefined) env.clearTimeout = rawClearTimeout; else delete env.clearTimeout;
    if (rawSetInterval !== undefined) env.setInterval = rawSetInterval; else delete env.setInterval;
    if (rawClearInterval !== undefined) env.clearInterval = rawClearInterval; else delete env.clearInterval;
  }

  const W = {
    metricVersion: 'stepped-v2',
    measurementMode: 'stepped-owned-v2',
    real: realNow,
    realNow,
    RawMC,
    task: 0,
    tasks: 0,
    gls,
    clocks,
    lateCallbacks,
    errors,
    lastStep: null,
    now: () => now,
    depth: () => ownedDepth,
    activeStep: () => activeStep,
    advance,
    beginStep,
    runOwned,
    drain,
    syncGpu,
    endStep,
    frame,
    breathe,
    markDrawCompleted: () => { if (activeStep && !activeStep.closed) activeStep.drawObserved = true; },
    cancelJob: (id, reason) => {
      const job = jobsById.get(id);
      if (job && job.state === 'pending') finishJobTerminal(job, 'cancelled', reason);
      return !!job;
    },
    supersedeJob: (id) => {
      const job = jobsById.get(id);
      if (job && job.state === 'pending') finishJobTerminal(job, 'superseded');
      return !!job;
    },
    getJob: (id) => jobsById.get(id) || null,
    resetStats: () => {
      lateCallbacks.length = 0;
      errors.length = 0;
    },
    restore,
  };

  env.__w = W;
  return W;
}

/** Install the stepped virtual clock & owned-work accounting onto `env` (used by unit tests). */
export function installSteppedClock(env = globalThis, opts = {}) {
  return virtualClockInitScript({ ...opts, env });
}

function classifySchedulerPath(ownedJobs) {
  if (!ownedJobs) return 'idle';
  if (ownedJobs.postTask > 0 && ownedJobs.messageChannel > 0) return 'mixed';
  if (ownedJobs.postTask > 0) return 'postTask';
  if (ownedJobs.messageChannel > 0) return 'messageChannel';
  if (ownedJobs.raf > 0) return 'raf';
  return 'idle';
}

function inferExpectedDraws(trace, nFrames, { rateMode = '60hz', stepHz = 60, explicitExpectedDraws = null } = {}) {
  if (Number.isFinite(explicitExpectedDraws) && explicitExpectedDraws >= 0) {
    return Math.floor(explicitExpectedDraws);
  }
  const actions = Array.isArray(trace && trace.actions) ? trace.actions : [];
  const hash = String((trace && trace.hash) || '');
  const playAction = actions.find((a) => a && a.kind === 'play');
  const continuousPlay = (
    (playAction && (playAction.startFrame ?? 0) === 0 && (playAction.stopFrame == null || playAction.stopFrame >= nFrames)) ||
    (/(?:^|&)play=1(?:&|$)/.test(hash) && (!playAction || playAction.stopFrame == null))
  );
  if (continuousPlay) {
    const div = rateMode === '60hz' && stepHz > 75 ? Math.max(1, Math.round(stepHz / 60)) : 1;
    return Math.max(1, Math.floor(nFrames / div));
  }
  if (actions.length > 0) return 1;
  return 0;
}

/** Summarize raw stepped frame rows + post-run page state with separated Draw / Stepped / GPU Sync metrics. */
export function summarizeSteppedRun(frameRows, post = {}, context = {}) {
  const nFrames = context.frames ?? frameRows.length;
  const stepMs = Number.isFinite(context.stepMs) && context.stepMs > 0 ? context.stepMs : DEFAULT_STEP_MS;
  const stepHz = Number.isFinite(context.stepHz) && context.stepHz > 0 ? context.stepHz : 1000 / stepMs;
  const rateMode = context.rateMode || '60hz';
  const expectedDraws = inferExpectedDraws(context.trace, nFrames, {
    rateMode,
    stepHz,
    explicitExpectedDraws: context.expectedDraws,
  });

  const inF = [];
  const task = [];
  const gpu = [];
  const script = [];
  const schedulerPaths = new Set();
  const invalidReasons = new Set();
  const pendingJobIds = [];
  let invalidSamples = 0;
  let missingDrawFrames = 0;
  const ownedJobs = {
    total: 0,
    postTask: 0,
    messageChannel: 0,
    raf: 0,
    input: 0,
    cancelled: 0,
    superseded: 0,
    late: 0,
  };

  let timelineStartMs = null;
  let timelineEndMs = null;
  let timelineDeltaSum = 0;
  let timelineDeltaSamples = 0;

  for (let i = 0; i < frameRows.length; i++) {
    const row = frameRows[i];
    const inMs = Number(row[0]) || 0;
    const taskMs = Number(row[1]) || 0;
    const gpuMs = Number(row[2]) || 0;
    const meta = row[4] && typeof row[4] === 'object' ? row[4] : null;
    const steppedMs = meta && Number.isFinite(meta.steppedScriptMs) ? meta.steppedScriptMs : (inMs + taskMs);

    inF.push(inMs);
    task.push(taskMs);
    gpu.push(gpuMs);
    script.push(steppedMs);

    if (meta) {
      ownedJobs.total += meta.taskCount || 0;
      ownedJobs.postTask += meta.postTaskCount || 0;
      ownedJobs.messageChannel += meta.channelCount || 0;
      ownedJobs.raf += meta.rafCount || 0;
      ownedJobs.input += meta.inputCount || 0;
      ownedJobs.cancelled += meta.cancelledCount || 0;
      ownedJobs.superseded += meta.supersededCount || 0;
      ownedJobs.late += meta.lateCount || 0;
      if (Array.isArray(meta.schedulerPaths)) {
        for (const p of meta.schedulerPaths) schedulerPaths.add(p);
      }
      if (meta.timelineStartMs !== null && meta.timelineStartMs !== undefined && timelineStartMs === null) {
        timelineStartMs = meta.timelineStartMs;
      }
      if (meta.timelineEndMs !== null && meta.timelineEndMs !== undefined) {
        timelineEndMs = meta.timelineEndMs;
      }
      if (Number.isFinite(meta.timelineDeltaMs)) {
        timelineDeltaSum += meta.timelineDeltaMs;
        timelineDeltaSamples++;
      }
      if (meta.invalid) {
        invalidSamples++;
        if (Array.isArray(meta.invalidReasons)) {
          for (const r of meta.invalidReasons) {
            invalidReasons.add(r);
            if (r === 'missing-expected-draw') missingDrawFrames++;
          }
        } else if (meta.invalidReason) {
          invalidReasons.add(meta.invalidReason);
          if (meta.invalidReason === 'missing-expected-draw') missingDrawFrames++;
        }
        if (Array.isArray(meta.pendingJobIds)) {
          for (const id of meta.pendingJobIds) pendingJobIds.push(id);
        }
      }
    }
  }

  const scriptStats = statsOf(script);
  const inFrameStats = statsOf(inF);
  const taskStats = statsOf(task);
  const gpuStats = statsOf(gpu);

  const perfSummary = post.perfSummary || null;
  const perfFrames = perfSummary
    ? (Number.isFinite(perfSummary.totalFrames) ? perfSummary.totalFrames : (perfSummary.frames || 0))
    : 0;
  const drawScriptStats = perfSummary && perfSummary.scriptTotalMs
    ? {
      ...perfSummary.scriptTotalMs,
      perfFrames,
      ringFrames: perfSummary.frames ?? perfSummary.scriptTotalMs.n ?? 0,
      expectedDraws,
      kind: 'page-perf-draw-script',
    }
    : null;

  if (expectedDraws > 0) {
    if (!post.hasPerf || !drawScriptStats) {
      invalidReasons.add('missing-perf-summary');
    } else if (perfFrames < expectedDraws) {
      invalidReasons.add('missing-expected-draw');
      missingDrawFrames = Math.max(missingDrawFrames, expectedDraws - perfFrames);
    }
  }

  const expectedVirtualDeltaMs = nFrames * stepMs;
  const timelineDeltaMs = (timelineStartMs !== null && timelineEndMs !== null)
    ? (timelineEndMs - timelineStartMs)
    : (timelineDeltaSamples > 0 ? timelineDeltaSum : null);
  const docTimelineSupported = !!(post.clocks && post.clocks.documentTimeline);
  const timelinePhaseOk = timelineDeltaMs !== null
    ? Math.abs(timelineDeltaMs - expectedVirtualDeltaMs) <= Math.max(0.05, nFrames * 1e-3)
    : !docTimelineSupported;
  if (docTimelineSupported && !timelinePhaseOk) {
    invalidReasons.add('timeline-phase-drift');
  }

  const errs = Array.isArray(context.errors) ? context.errors : [];
  const valid = errs.length === 0 && invalidSamples === 0 && invalidReasons.size === 0;

  return {
    metricVersion: STEPPED_METRIC_VERSION,
    measurementMode: STEPPED_MEASUREMENT_MODE,
    schedulerPath: classifySchedulerPath(ownedJobs),
    schedulerPaths: [...schedulerPaths].sort(),
    valid,
    ok: valid,
    invalidSamples,
    invalidReasons: [...invalidReasons],
    pendingJobIds,
    expectedDraws,
    perfFrames,
    missingDrawFrames,
    ownedJobs,
    timelineStartMs,
    timelineEndMs,
    timelineDeltaMs,
    expectedVirtualDeltaMs,
    timelinePhaseOk,
    // Three strictly separated measurements (drawScriptMs is NEVER added back into steppedScriptMs):
    steppedScriptMs: {
      ...scriptStats,
      kind: 'stepped-script-union',
      excludes: ['unrelated-tasks', 'inter-task-waits', 'harness-sentinels', 'draw-script-readdition'],
    },
    drawScriptMs: drawScriptStats,
    gpuSyncMs: {
      ...gpuStats,
      kind: 'gl-finish-readpixels-wait',
      includesReadbackWait: true,
      pureGpuExecutionTime: false,
    },
    // Backwards-compatible fields for downstream consumers (run.mjs, mini-result.mjs, perf.test.js):
    script: scriptStats,
    inFrame: inFrameStats,
    task: taskStats,
    gpu: gpuStats,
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
  };
}

function buildUrl(port, trace, { opt, q, gpuStage, query: extraQuery }) {
  const qs = [];
  if (extraQuery) {
    const cleaned = String(extraQuery).replace(/^\?/, '').trim();
    if (cleaned) qs.push(cleaned);
  }
  if (opt) qs.push(`opt=${encodeURIComponent(opt)}`);
  if (q) qs.push(`q=${encodeURIComponent(q)}`);
  if (gpuStage) qs.push('gpuStage=1');
  const query = qs.length ? `?${qs.join('&')}` : '';
  const hash = trace.hash ? `#${String(trace.hash).replace(/^#/, '')}` : '';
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
  const traces = opts.hash
    ? [{
      id: opts.traceId || 'custom-hash',
      priority: 1,
      group: 'custom',
      label: opts.label || `custom #${String(opts.hash).replace(/^#/, '')}`,
      hash: String(opts.hash).replace(/^#/, ''),
      frames: opts.frames ? Math.max(1, Math.floor(Number(opts.frames))) : 120,
      warmup: opts.warmup !== undefined && opts.warmup !== null ? Math.max(0, Math.floor(Number(opts.warmup))) : 65,
      actions: [],
    }]
    : resolveTraces(opts.trace || 'all');
  const framesOverride = opts.frames ? Math.max(1, Math.floor(Number(opts.frames))) : null;
  const repeats = Math.max(1, Math.floor(Number(opts.repeats ?? 3)));
  const warmupOverride = opts.warmup !== undefined && opts.warmup !== null ? Math.max(0, Math.floor(Number(opts.warmup))) : null;
  const optStr = opts.opt || '';
  const qStr = opts.q || '';
  const extraQuery = opts.query || '';
  const gpuStage = !!opts.gpuStage;
  const software = !!opts.software;
  const oracleSaveDir = opts.oracleSave ? path.resolve(opts.oracleSave) : null;
  const oracleCheckDir = opts.oracleCheck ? path.resolve(opts.oracleCheck) : null;
  const oracleTol = Math.max(0, Number(opts.oracleTol ?? 0));
  const oracleFramesOverride = opts.oracleFrames || null;
  const deviceProfile = opts.device ? pickDevices(opts.device)[0] : null;
  const viewport = opts.viewport
    ? (typeof opts.viewport === 'string' ? parseViewport(opts.viewport) : opts.viewport)
    : (deviceProfile ? { ...deviceProfile.viewport } : { width: 1280, height: 960 });
  const dpr = opts.dpr !== undefined && opts.dpr !== null
    ? Number(opts.dpr)
    : (deviceProfile ? deviceProfile.dpr : 2);
  const stepHz = Number.isFinite(Number(opts.hz)) && Number(opts.hz) > 0 ? Number(opts.hz) : 60;
  const stepMs = Number.isFinite(Number(opts.stepMs)) && Number(opts.stepMs) > 0 ? Number(opts.stepMs) : (1000 / stepHz);
  const rateMode = opts.rate ? String(opts.rate) : null;
  const deadlineMs = Number.isFinite(Number(opts.deadlineMs)) && Number(opts.deadlineMs) >= 0
    ? Number(opts.deadlineMs)
    : DEFAULT_DEADLINE_MS;
  const quiet = !!opts.quiet || !!opts.json || !!opts.compact;
  const htmlBuild = extractBuildInfo({ htmlPath });
  const loadStart = os.loadavg().map((v) => Math.round(v * 100) / 100);

  const { chromium } = await loadPlaywright();
  const chromeBin = resolveChromeBin();
  const srv = await startHtmlServer(htmlPath, 0);
  const localOrigin = `http://127.0.0.1:${srv.port}/`;

  const launchArgs = software
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars', '--force-color-profile=srgb']
    : ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars', '--force-color-profile=srgb'];

  const browser = await chromium.launch({
    headless: true,
    executablePath: chromeBin,
    args: launchArgs,
  });

  let telemetryPostsBlocked = 0;
  const runs = [];
  const oracleResults = [];
  let oracleAllOk = true;

  try {
    if (!quiet) {
      const modeTag = software ? 'SwiftShader (software)' : 'Metal WebGL2';
      const devTag = deviceProfile ? ` [${deviceProfile.id}]` : '';
      const rateTag = `${stepHz}Hz${rateMode ? `/${rateMode}` : ''}`;
      console.log(`stepped-cost (${STEPPED_METRIC_VERSION}): ${traces.length} trace(s), ${repeats} repeat(s) each | ${modeTag} | ${viewport.width}x${viewport.height}@${dpr}x${devTag} | ${rateTag} | html=${scrubText(htmlPath)} | load1=${loadStart[0]}`);
    }

    for (const trace of traces) {
      const nFrames = framesOverride || trace.frames || 180;
      const nWarmup = warmupOverride !== null ? warmupOverride : (trace.warmup ?? 90);
      const url = buildUrl(srv.port, trace, { opt: optStr, q: qStr, gpuStage, query: extraQuery });
      const doOracle = !!(oracleSaveDir || oracleCheckDir);
      const captureFrames = doOracle ? resolveOracleFrames(trace, nFrames, oracleFramesOverride) : [];
      const oracleSel = trace.tab === 'surface' ? '#stage3' : '#stage2';
      const expectedPerRun = inferExpectedDraws(trace, nFrames, {
        rateMode: rateMode || '60hz',
        stepHz,
        explicitExpectedDraws: opts.expectedDraws,
      });
      const expectDrawPerFrame = expectedPerRun >= nFrames && nFrames > 0;

      for (let r = 0; r < repeats; r++) {
        // Fresh isolated Chromium context per case: block service workers and external requests.
        const ctx = await browser.newContext({
          viewport,
          deviceScaleFactor: dpr,
          hasTouch: deviceProfile ? !!deviceProfile.touch : false,
          isMobile: deviceProfile ? !!(deviceProfile.touch && viewport.width < 600) : false,
          colorScheme: opts.colorScheme || 'light',
          reducedMotion: 'no-preference',
          serviceWorkers: 'block',
        });
        await ctx.route('**/*', (route) => {
          const reqUrl = route.request().url();
          if (/fn-telemetry\.mathornament\.workers\.dev|\/api\/ingest\b/i.test(reqUrl)) {
            telemetryPostsBlocked++;
            // Preserve nightly lab telemetry-post detector (tools/jerk-daily/lab/play4x.mjs) when active.
            if (process.env.JD_POSTS_FILE && /\/api\/ingest(?:$|\?)/.test(reqUrl)) {
              return route.fallback();
            }
            return route.abort();
          }
          if (reqUrl.startsWith(localOrigin) || reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) {
            return route.continue();
          }
          return route.abort();
        });
        await ctx.addInitScript(virtualClockInitScript, { stepMs, deadlineMs });
        await ctx.addInitScript({ content: paneReadyScript });

        let page = null;
        try {
          page = await ctx.newPage();
          const errs = [];
          page.on('pageerror', (e) => errs.push(String((e && e.message) || e).slice(0, 160)));

          await page.goto(url, { waitUntil: 'load' });

          // Settle the page on its virtual clock and load the shared playTrace player of src/perf.js.
          const initInfo = await page.evaluate(async ({ nWarmup, traceSpec, rateMode }) => {
            const W = window.__w;
            // Boot the page first for a few frames so window.orbiflow is ready before optional rate change.
            const bootFrames = Math.min(nWarmup, 8);
            for (let i = 0; i < bootFrames; i++) await W.frame(null);
            if (rateMode && window.orbiflow && window.orbiflow.motion && typeof window.orbiflow.motion.set === 'function') {
              window.orbiflow.motion.set({ rate: rateMode });
              document.dispatchEvent(new Event('visibilitychange'));
            }
            // (then on until it has its picture, and only then the frames that warm it up: its programs are made in the card's time)
            const pictured = (more) => window.__untilPictured({ frame: () => W.frame(null), breathe: W.breathe, real: W.realNow, ...more });
            let { lacks } = await pictured();
            if (!lacks.length) { for (let i = bootFrames; i < nWarmup; i++) await W.frame(null); ({ lacks } = await pictured({ still: 4 })); }
            if (!(window.orbiflow && window.orbiflow.state)) {
              return { ok: false, err: 'window.orbiflow.state missing after warmup' };
            }
            const mod = await import('/__src/perf.js');
            const drv = mod.createDomTraceDrivers(document);
            window.__tracePlayer = mod.playTrace(traceSpec, drv);

            // Reset in-page perf ruler & harness stats before measured window.
            const hasPerf = !!(window.orbiflow.perf && typeof window.orbiflow.perf.summary === 'function');
            if (hasPerf && typeof window.orbiflow.perf.reset === 'function') {
              window.orbiflow.perf.reset();
            }
            if (typeof W.resetStats === 'function') W.resetStats();
            const { sig, print, chart, main } = window.orbiflow.state();
            return { ok: true, hasPerf, lacks, sig, print, chart, main };
          }, { nWarmup, traceSpec: { ...trace, frames: nFrames }, rateMode });

          // (no number: what the run says in place of one)
          const refuse = (why) => {
            const failRow = {
              id: trace.id,
              label: trace.label,
              run: r + 1,
              metricVersion: STEPPED_METRIC_VERSION,
              measurementMode: STEPPED_MEASUREMENT_MODE,
              ok: false,
              valid: false,
              err: `${why}${errs.length ? ` (${errs.join('; ')})` : ''}`,
            };
            runs.push(failRow);
            if (!quiet) console.log(`${trace.id.padEnd(26)} run ${r + 1} | REFUSED: ${failRow.err}`);
          };
          if (!initInfo.ok) { refuse(initInfo.err); continue; }
          const fault = pictureFault(trace, initInfo);
          if (fault) { refuse(fault); break; }                       // (another run of it would say the same)

          const wantOracleThisRun = doOracle && r === 0;
          const frameRows = [];
          const capturedPngs = new Map();

          if (!wantOracleThisRun) {
            // Fast path: execute all frames in one page.evaluate with zero Node<->Browser IPC per frame.
            const evalRes = await page.evaluate(async ({ nFrames, expectDrawPerFrame }) => {
              const W = window.__w;
              const player = window.__tracePlayer;
              const rows = new Array(nFrames);
              const fOpts = expectDrawPerFrame ? { expectDraw: true } : {};
              for (let f = 0; f < nFrames; f++) {
                rows[f] = await W.frame(() => { player.step(f); }, fOpts);
              }
              return rows;
            }, { nFrames, expectDrawPerFrame });
            for (let f = 0; f < evalRes.length; f++) frameRows.push(evalRes[f]);
          } else {
            // Chunked execution stopping ONLY on oracle capture frames so non-oracle frames stay zero-IPC.
            let cursor = 0;
            for (const targetF of captureFrames) {
              if (targetF >= cursor) {
                const chunk = await page.evaluate(async ({ from, to, expectDrawPerFrame }) => {
                  const W = window.__w;
                  const player = window.__tracePlayer;
                  const rows = [];
                  const fOpts = expectDrawPerFrame ? { expectDraw: true } : {};
                  for (let f = from; f <= to; f++) {
                    rows.push(await W.frame(() => { player.step(f); }, fOpts));
                  }
                  return rows;
                }, { from: cursor, to: targetF, expectDrawPerFrame });
                for (const row of chunk) frameRows.push(row);
                cursor = targetF + 1;
              }
              const png = await page.locator(oracleSel).screenshot({ type: 'png', animations: 'allow' });
              capturedPngs.set(targetF, png);
            }
            if (cursor < nFrames) {
              const tail = await page.evaluate(async ({ from, to, expectDrawPerFrame }) => {
                const W = window.__w;
                const player = window.__tracePlayer;
                const rows = [];
                const fOpts = expectDrawPerFrame ? { expectDraw: true } : {};
                for (let f = from; f <= to; f++) {
                  rows.push(await W.frame(() => { player.step(f); }, fOpts));
                }
                return rows;
              }, { from: cursor, to: nFrames - 1, expectDrawPerFrame });
              for (const row of tail) frameRows.push(row);
            }
          }

          // Read final page state, window.orbiflow.perf.summary(), clock diagnostics, and legacy fn.times snapshot.
          const post = await page.evaluate(({ nFrames }) => {
            const W = window.__w;
            const st = window.orbiflow.state();
            const hasPerf = !!(window.orbiflow.perf && typeof window.orbiflow.perf.summary === 'function');
            const perfSummary = hasPerf ? window.orbiflow.perf.summary(nFrames) : null;
            const flags = window.orbiflow.flags && typeof window.orbiflow.flags.get === 'function' ? window.orbiflow.flags.get() : null;
            const knobs = window.orbiflow.knobs && typeof window.orbiflow.knobs.get === 'function' ? window.orbiflow.knobs.get() : null;
            const motion = window.orbiflow.motion && typeof window.orbiflow.motion.get === 'function' ? window.orbiflow.motion.get() : null;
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
              main: st.main,
              lacks: window.__paneLacks().filter((what) => !/being made/.test(what)),   // (a program that a motion brings is part of its cost)
              dec: !!st.dec,
              buildId: window.__ORBIFLOW_BUILD__ || null,
              hasPerf,
              perfSummary,
              flags,
              knobs,
              motion,
              times,
              clocks: W.clocks ? {
                ...W.clocks,
                unsupported: Array.isArray(W.clocks.unsupported) ? W.clocks.unsupported.slice() : [],
                warnings: Array.isArray(W.clocks.warnings) ? W.clocks.warnings.slice() : [],
              } : null,
              lateCallbacks: Array.isArray(W.lateCallbacks) ? W.lateCallbacks.slice(0, 20) : [],
              harnessErrors: Array.isArray(W.errors) ? W.errors.slice(0, 20) : [],
            };
          }, { nFrames });

          // The picture itself, once a trace: the page's own word that it is there is not enough (two stills, and the second is kept: the
          // browser shows a canvas when it is asked for a picture, and the first one after frames that nobody looked at is an older one).
          let gone = pictureFault(trace, post);
          if (!gone && r === 0) {
            const still = () => page.locator(oracleSel).screenshot({ type: 'png', animations: 'allow', scale: 'css' });
            await still();
            const share = paintedShare(decodePng(await still()));
            if (share < LEAST_PAINTED) gone = `next to nothing to be seen in the pane: ${(100 * share).toFixed(1)} % of it is painted`;
          }
          if (gone) { refuse(gone); break; }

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

          const effectiveRate = (post.motion && post.motion.rate) || rateMode || '60hz';
          const summary = summarizeSteppedRun(frameRows, post, {
            frames: nFrames,
            stepMs,
            stepHz,
            rateMode: effectiveRate,
            trace,
            errors: errs,
            expectedDraws: opts.expectedDraws,
          });

          const row = {
            id: trace.id,
            priority: trace.priority,
            group: trace.group,
            label: trace.label,
            traceHash: trace.hash || null,
            run: r + 1,
            frames: nFrames,
            warmup: nWarmup,
            targetRate: effectiveRate,
            targetHz: stepHz,
            stepHz,
            stepMs,
            device: deviceProfile ? deviceProfile.id : null,
            browser: 'Chromium',
            iframe: false,
            viewport,
            dpr,
            buildId: post.buildId,
            ...summary,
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
            motion: post.motion,
            times: post.times,
            clocks: post.clocks,
            lateCallbacks: post.lateCallbacks,
          };
          runs.push(row);

          if (!quiet) {
            const drawP95 = row.drawScriptMs ? f2(row.drawScriptMs.p95) : '-';
            const tlStr = row.timelineDeltaMs != null ? `tl ${row.timelineDeltaMs.toFixed(0)}ms` : 'tl -';
            const badStr = row.valid ? '' : ` INVALID(${row.invalidReasons.join(',')})`;
            console.log(
              `${trace.id.padEnd(26)} run ${r + 1}`
              + ` | stepped: p50 ${f2(row.scriptP50).padStart(6)} p95 ${f2(row.scriptP95).padStart(6)} mean ${f2(row.scriptMean).padStart(6)}`
              + ` | draw: p95 ${drawP95.padStart(6)}`
              + ` | gpuSync: p50 ${f2(row.gpuP50).padStart(6)} p95 ${f2(row.gpuP95).padStart(6)}`
              + ` | ${row.schedulerPath} ${tlStr} | ${row.gls} GL${row.errs ? `, ${row.errs} err` : ''}${badStr}`,
            );
          }
        } finally {
          if (page) await page.close().catch(() => null);
          await ctx.close().catch(() => null);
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
    const drawRuns = groupRuns.filter((r) => r.drawScriptMs);
    const tlRuns = groupRuns.filter((r) => Number.isFinite(r.timelineDeltaMs));
    summaries.push({
      id: trace.id,
      priority: trace.priority,
      group: trace.group,
      label: trace.label,
      metricVersion: STEPPED_METRIC_VERSION,
      measurementMode: STEPPED_MEASUREMENT_MODE,
      schedulerPath: groupRuns[0].schedulerPath || 'idle',
      valid: groupRuns.every((r) => r.valid !== false),
      invalidSamples: groupRuns.reduce((s, r) => s + (r.invalidSamples || 0), 0),
      repeats: groupRuns.length,
      frames: groupRuns[0].frames,
      // Backwards-compatible flat fields (steppedScript + gpuSync)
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
      // Explicit separated summary fields
      steppedScriptP50: medianOf(groupRuns.map((r) => r.scriptP50)),
      steppedScriptP95: medianOf(groupRuns.map((r) => r.scriptP95)),
      drawScriptP50: drawRuns.length ? medianOf(drawRuns.map((r) => r.drawScriptMs.p50)) : null,
      drawScriptP95: drawRuns.length ? medianOf(drawRuns.map((r) => r.drawScriptMs.p95)) : null,
      gpuSyncP50: medianOf(groupRuns.map((r) => r.gpuP50)),
      gpuSyncP95: medianOf(groupRuns.map((r) => r.gpuP95)),
      timelineDeltaMs: tlRuns.length ? medianOf(tlRuns.map((r) => r.timelineDeltaMs)) : null,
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
    metricVersion: STEPPED_METRIC_VERSION,
    measurementMode: STEPPED_MEASUREMENT_MODE,
    ok: oracleAllOk && runs.every((r) => r.ok !== false && r.valid !== false),
    meta: {
      metricVersion: STEPPED_METRIC_VERSION,
      measurementMode: STEPPED_MEASUREMENT_MODE,
      buildId: htmlBuild.buildId || null,
      html: opts.rawHost ? htmlPath : path.basename(htmlPath),
      traceSpec: opts.hash ? `hash:${opts.hash}` : (opts.trace || 'all'),
      frames: framesOverride,
      repeats,
      warmup: warmupOverride,
      opt: optStr || null,
      q: qStr || null,
      query: extraQuery || null,
      gpuStage,
      software,
      device: deviceProfile ? deviceProfile.id : null,
      browser: 'Chromium',
      iframe: false,
      viewport,
      dpr,
      targetHz: stepHz,
      stepHz,
      stepMs,
      targetRate: rateMode || '60hz',
      deadlineMs,
      serviceWorkersBlocked: true,
      externalRequestsBlocked: true,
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
    refused: traces.filter((t) => !summaries.some((s) => s.id === t.id)).map((t) => ({ id: t.id, label: t.label, why: runs.find((r) => r.id === t.id && r.err)?.err ?? 'it was not run' })),
    oracle: oracleResults,
  };
}

function parseCliArgs(argv) {
  const opts = {
    html: DEFAULT_HTML,
    trace: 'all',
    hash: null,
    query: '',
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
    device: null,
    viewport: null,
    dpr: null,
    hz: 60,
    rate: null,
    deadlineMs: DEFAULT_DEADLINE_MS,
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
    else if (a === '--hash') { opts.hash = next; i++; }
    else if (a === '--query') { opts.query = next || ''; i++; }
    else if (a === '--frames') { opts.frames = Number(next); i++; }
    else if (a === '--repeats') { opts.repeats = Number(next); i++; }
    else if (a === '--warmup') { opts.warmup = Number(next); i++; }
    else if (a === '--opt') { opts.opt = next || ''; i++; }
    else if (a === '--q') { opts.q = next || ''; i++; }
    else if (a === '--oracle-save') { opts.oracleSave = next; i++; }
    else if (a === '--oracle-check') { opts.oracleCheck = next; i++; }
    else if (a === '--oracle-tol') { opts.oracleTol = Number(next); i++; }
    else if (a === '--oracle-frames') { opts.oracleFrames = next; i++; }
    else if (a === '--device') { opts.device = next; i++; }
    else if (a === '--viewport') { opts.viewport = next; i++; }
    else if (a === '--dpr') { opts.dpr = Number(next); i++; }
    else if (a === '--out') { opts.out = next; i++; }
    else if (a === '--hz') { opts.hz = Number(next); i++; }
    else if (a === '--rate') { opts.rate = next; i++; }
    else if (a === '--deadline-ms') { opts.deadlineMs = Number(next); i++; }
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
      'Usage: node tools/perf/stepped-cost.mjs [--html <path>] [--trace <id|core|jets|all> | --hash <hash>]\n'
      + '       [--frames 180] [--repeats 3] [--warmup 90] [--opt key:val,...] [--q key:val,...] [--query <qs>]\n'
      + '       [--gpu-stage] [--software] [--device <id>] [--viewport 1280x960] [--dpr 2]\n'
      + '       [--hz 60] [--rate 60hz|native] [--deadline-ms 5000]\n'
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
      refused: report.refused,
      out: opts.out || null,
    }));
  } else if (opts.json) {
    console.log(JSON.stringify(report));
  }
  process.exit(report.ok ? 0 : 1);
}
