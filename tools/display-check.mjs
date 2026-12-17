// Read only the frame stamp in a dedicated WebKit window. No images or
// collector requests. The ordinary offscreen test driver never starts this.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { openWebKit } from './lib/webkit.mjs';
import { servePage } from './lib/serve.mjs';
import { displayCadence } from './lib/display-cadence.mjs';

// The strip is serialized into the test page. Keep its counter independent
// of WebKit so the same ordering is exercised by the unit checks.
export function submissionCounts() {
  const stats = { samples: 0, repeatedPose: 0, glFrames: 0, repeatedGpuFrame: 0, emptyDraw: 0,
    fluidFrames: 0, overlayFrames: 0, repeatedOverlayFrame: 0, emptyOverlayDraw: 0 };
  let serial, lastPose, submittedAt;
  function counter(frames, repeated, empty) {
    let previous, seq, generation, source;
    return gpu => {
      if (!(Number.isSafeInteger(gpu?.gpuFrameSeq) && gpu.gpuFrameSeq > 0)) {
        previous = undefined;
        return false;
      }
      stats[frames]++;
      // Monitors reuse their metrics object. Copy the numbers on this beat.
      if (previous === serial - 1 && source === gpu.source &&
          generation === gpu.gpuGeneration && seq === gpu.gpuFrameSeq) stats[repeated]++;
      if (gpu.drawCalls === 0) stats[empty]++;
      previous = serial;
      seq = gpu.gpuFrameSeq;
      generation = gpu.gpuGeneration;
      source = gpu.source;
      return true;
    };
  }
  const primary = counter('glFrames', 'repeatedGpuFrame', 'emptyDraw');
  const overlay = counter('overlayFrames', 'repeatedOverlayFrame', 'emptyOverlayDraw');
  return {
    stats,
    mark(sn, pose) {
      if (Number.isFinite(pose)) {
        stats.samples++;
        if (serial === sn - 1 && pose === lastPose) stats.repeatedPose++;
      }
      serial = sn;
      lastPose = pose;
    },
    submitted(gpu, marks) {
      if (serial === undefined || submittedAt === serial) return;
      submittedAt = serial;
      const measured = primary(gpu);
      // On Jets the disc draws the overlay. On Pebbles it draws the print.
      const fluid = gpu?.source === 'fluid-gl';
      if (fluid && measured) stats.fluidFrames++;
      overlay(fluid ? marks : null);
    },
  };
}

function installStrip(measure, safari) {
  const c = document.createElement('canvas');
  c.width = 208; c.height = 8;
  c.style.cssText = 'position:fixed;top:0;left:0;width:208px;height:8px;pointer-events:none;z-index:2147483647';
  // Anchor to the bottom of the dedicated Safari content area, clear
  // of browser chrome and rounded corners. The native crop matches it.
  if (safari) Object.assign(c.style, { top: 'auto', bottom: '16px', left: '32px' });
  document.body.appendChild(c);
  const g = c.getContext('2d', { alpha: false });
  function cell(i, color) {
    g.fillStyle = color;
    g.fillRect(8 * i, 0, 8, 8);
  }
  for (const i of [0, 2, 25]) cell(i, '#f0f');
  for (const i of [1, 3, 24]) cell(i, '#0f0');
  const counts = measure();
  window.__orbiflowStrip = {
    stats: counts.stats,
    sampled: -Infinity,
    watching() { return performance.now() - this.sampled < 1000; },
    submitted(gpu) {
      counts.submitted(gpu, gpu?.source === 'fluid-gl' ? window.orbiflow?.disc?.getGpuMetrics?.() : null);
    },
    mark(sn) {
      counts.mark(sn, window.orbiflow?.play()?.done);
      const n = sn & 65535;
      const check = ~(n ^ (n >> 4) ^ (n >> 8) ^ (n >> 12)) & 15;
      const bits = (n << 4) | check;
      for (let i = 0; i < 20; i++) cell(i + 4, (bits >> (19 - i)) & 1 ? '#fff' : '#000');
    },
  };
}

export function displayCase(args) {
  const custom = args.find(a => a.startsWith('k='));
  if (args.includes('--jets-orbit')) return {
    width: 1554, height: 994,
    hash: custom || 'k=%2A642&p=k0-k1-k2&c=&print=jets&marks=1&v=0_-1.9966316666_0.563319113_-0.4453469767&dir=orbit.6&play=1&paused=1',
  };
  if (args.includes('--pebbles')) return {
    width: 1457, height: 1033,
    hash: custom || 'k=*642&p=k0-k1-k2&c=&print=pebbles&v=0_1.6563943902_0.5326586808_-0.0401337647&z=1.208&pan=0.1397304_0.0501155&rate=4&dir=orbit.6&play=1&paused=1',
  };
  return {
    width: 1349, height: 898,
    hash: custom || 'k=*642&p=k0-k1-k2&c=&print=jets&v=0_1.8738198266_0.3417691545_0.4429036166&dir=mirror.1&play=1&paused=1',
  };
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await run(process.argv.slice(2));
}

async function run(args) {
  if (!args.includes('--read-strip')) throw new Error('Pass --read-strip to show a temporary test window and measure its 208×8 point marker with ScreenCaptureKit.');
  const file = args.find(a => a.endsWith('.html')) || 'docs/index.html';
  const { width, height, hash } = displayCase(args);
  const seconds = Number(args.find(a => a.startsWith('--seconds='))?.split('=')[1] || 10);
  if (!(seconds >= 2 && seconds <= 90)) throw new Error('Use 2 to 90 seconds.');
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-strip-'));
  const binary = path.join(cache, 'read');
  const src = fileURLToPath(new URL('./webkit/strip.swift', import.meta.url));
  let server, page, child;
  try {
    if (spawnSync('swiftc', ['-O', src, '-o', binary], { stdio: 'inherit' }).status !== 0) throw new Error('Could not build the frame reader');
    const safari = args.includes('--safari');
    const title = 'Orbiflow strip ' + randomUUID();
    const html = fs.readFileSync(file, 'utf8').replace('<body>', () => '<body><script>(' + installStrip + ')(' + submissionCounts + ',' + safari + ')</script>');
    const lab = await servePage(Buffer.from(html), {
      at: ['/'], headers: { 'Content-Security-Policy': "connect-src 'self' blob: data:" },
    });
    server = lab.server;
    page = safari
      ? await (await import('./perf/bench-safari.mjs')).openSafariStrip({ width, height, origin: lab.origin, title })
      : await openWebKit({ width, height, dpr: 2, checkDisplay: true });
    await page.goto(lab.origin + '/?debug=1#' + hash);
    await page.waitForFunction(() => window.orbiflow?.sync.get().frames > 60, null, { timeout: 12000 });
    const read = () => page.evaluate(() => {
      const a = window.orbiflow, s = a.sync.get();
      return { at: performance.now(), frames: s.frames, skips: s.skips, by: s.by, hz: s.displayHz,
        serial: s.serial, generation: s.generation, ahead: s.ahead,
        late: s.webkitBegunLate, face: s.mark.face, step: a.fluid()?.stepCount,
        drawing: window.__orbiflowStrip.stats };
    });
    const before = await read();
    const observer = displayCadence();
    let counted = 0, lastReport = -Infinity;
    const pending = [];
    // Keep WebDriver traffic independent of miss frequency. A busy burst
    // must not trigger a round trip to Safari for every missing picture.
    const sendBatch = async sampled => {
      counted += await page.evaluate(({ codes, since, sampled }) => {
        const strip = window.__orbiflowStrip;
        if (sampled) strip.sampled = performance.now();
        if (!codes.length) return 0;
        const current = window.orbiflow.sync.get().serial;
        let added = 0;
        for (const code of codes) {
          const age = (current - code) & 65535;
          if (age < 120 && current - age > since && strip.missed(current - age)) added++;
        }
        return added;
      }, { codes: pending.splice(0), since: before.serial, sampled });
    };
    child = spawn(binary, safari ? ['--safari', title] : [String(page.windowNumber)], { stdio: ['ignore', 'pipe', 'inherit'] });
    const timeout = setTimeout(() => child.kill(), seconds * 1000);
    try {
      for await (const line of createInterface({ input: child.stdout })) {
        const row = JSON.parse(line);
        if (row.t === 'error') throw new Error(row.message);
        const advances = observer.counts.advances;
        pending.push(...observer.read(row));
        if (observer.counts.advances > advances && row.ms - lastReport >= 400) {
          lastReport = row.ms;
          await sendBatch(true);
        }
      }
    } finally { clearTimeout(timeout); }
    if (pending.length) await sendBatch(false);
    const after = await read();
    const drawing = Object.fromEntries(Object.keys(after.drawing).map(k => [k, after.drawing[k] - before.drawing[k]]));
    console.log({ before, after, drawing, observed: observer.counts, addedToMeter: counted });
    observer.verify(before, after);
  } finally {
    child?.kill();
    await page?.close();
    server?.close();
    fs.rmSync(cache, { recursive: true, force: true });
  }
}
