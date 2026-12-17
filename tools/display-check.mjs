// Read only the frame stamp in a dedicated WebKit window. No images or
// collector requests. The ordinary offscreen test driver never starts this.
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { openWebKit } from './lib/webkit.mjs';
import { servePage } from './lib/serve.mjs';
import { displayCadence } from './lib/display-cadence.mjs';

function installStrip() {
  const c = document.createElement('canvas');
  c.width = 208; c.height = 8;
  c.style.cssText = 'position:fixed;top:0;left:0;width:208px;height:8px;pointer-events:none;z-index:2147483647';
  document.body.appendChild(c);
  const g = c.getContext('2d', { alpha: false });
  function cell(i, color) {
    g.fillStyle = color;
    g.fillRect(8 * i, 0, 8, 8);
  }
  for (const i of [0, 2, 25]) cell(i, '#f0f');
  for (const i of [1, 3, 24]) cell(i, '#0f0');
  let last;
  const stats = { samples: 0, repeatedPose: 0, glFrames: 0, repeatedGpuFrame: 0, emptyDraw: 0 };
  window.__orbiflowStrip = {
    stats,
    sampled: -Infinity,
    watching() { return performance.now() - this.sampled < 1000; },
    mark(sn) {
      const app = window.orbiflow;
      const pose = app?.play()?.done, gpu = app?.disc.getGpuMetrics();
      if (Number.isFinite(pose)) {
        stats.samples++;
        if (pose === last?.pose) stats.repeatedPose++;
      }
      if (gpu?.gpuFrameSeq > 0) {
        stats.glFrames++;
        if (last?.seq === gpu.gpuFrameSeq) stats.repeatedGpuFrame++;
        if (!gpu.drawCalls) stats.emptyDraw++;
      }
      last = { pose, seq: gpu?.gpuFrameSeq };
      const n = sn & 65535;
      const check = ~(n ^ (n >> 4) ^ (n >> 8) ^ (n >> 12)) & 15;
      const bits = (n << 4) | check;
      for (let i = 0; i < 20; i++) cell(i + 4, (bits >> (19 - i)) & 1 ? '#fff' : '#000');
    },
  };
}

const args = process.argv.slice(2);
if (!args.includes('--read-strip')) throw new Error('Pass --read-strip to show a temporary test window and measure its 208×8 point marker with ScreenCaptureKit.');
const file = args.find(a => a.endsWith('.html')) || 'docs/index.html';
const pebbles = args.includes('--pebbles');
const hash = args.find(a => a.startsWith('k=')) || (pebbles
  ? 'k=*642&p=k0-k1-k2&c=&print=pebbles&v=0_1.6563943902_0.5326586808_-0.0401337647&z=1.208&pan=0.1397304_0.0501155&rate=4&dir=orbit.6&play=1&paused=1'
  : 'k=*642&p=k0-k1-k2&c=&print=jets&v=0_1.8738198266_0.3417691545_0.4429036166&dir=mirror.1&play=1&paused=1');
const seconds = Number(args.find(a => a.startsWith('--seconds='))?.split('=')[1] || 10);
if (!(seconds >= 2 && seconds <= 90)) throw new Error('Use 2 to 90 seconds.');
const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-strip-'));
const binary = path.join(cache, 'read');
const src = fileURLToPath(new URL('./webkit/strip.swift', import.meta.url));
let server, page, child;
try {
  if (spawnSync('swiftc', ['-O', src, '-o', binary], { stdio: 'inherit' }).status !== 0) throw new Error('Could not build the frame reader');
  const html = fs.readFileSync(file, 'utf8').replace('<body>', () => '<body><script>(' + installStrip + ')()</script>');
  const lab = await servePage(Buffer.from(html));
  server = lab.server;
  // Safari viewports and pixel ratios of the two reported Play sessions.
  page = await openWebKit({ width: pebbles ? 1457 : 1349, height: pebbles ? 1033 : 898, dpr: 2, checkDisplay: true });
  await page.goto(lab.origin + '/?debug=1#' + hash);
  await page.waitForFunction(() => window.orbiflow?.sync.get().frames > 60, null, { timeout: 12000 });
  const read = () => page.evaluate(() => {
    const a = window.orbiflow, s = a.sync.get();
    return { at: performance.now(), frames: s.frames, skips: s.skips, by: s.by, hz: s.displayHz,
      serial: s.serial, late: s.webkitBegunLate, face: s.mark.face, step: a.fluid()?.stepCount,
      drawing: window.__orbiflowStrip.stats };
  });
  const before = await read();
  const observer = displayCadence();
  let counted = 0, lastReport = -Infinity;
  child = spawn(binary, [String(page.windowNumber)], { stdio: ['ignore', 'pipe', 'inherit'] });
  const timeout = setTimeout(() => child.kill(), seconds * 1000);
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      const row = JSON.parse(line);
      if (row.t === 'error') throw new Error(row.message);
      const missing = observer.read(row);
      if (missing.length || (row.t === 'frame' && row.ms - lastReport >= 400)) {
        lastReport = row.ms;
        // Unwrap the 16-bit code against the current submission. Ignore
        // stale reports. The page deduplicates its own timing evidence.
        counted += await page.evaluate(codes => {
          window.__orbiflowStrip.sampled = performance.now();
          if (!codes.length) return 0;
          const current = window.orbiflow.sync.get().serial;
          let added = 0;
          for (const code of codes) {
            const age = (current - code) & 65535;
            if (age < 120 && window.__orbiflowStrip.missed(current - age)) added++;
          }
          return added;
        }, missing);
      }
    }
  } finally { clearTimeout(timeout); }
  const after = await read();
  const drawing = Object.fromEntries(Object.keys(after.drawing).map(k => [k, after.drawing[k] - before.drawing[k]]));
  console.log({ before, after, drawing, observed: observer.counts, addedToMeter: counted });
  if (observer.counts.frames < 30) throw new Error('Insufficient readable frame numbers');
  if (after.skips - before.skips < counted) throw new Error('Missing display evidence in the meter');
} finally {
  child?.kill();
  await page?.close();
  server?.close();
  fs.rmSync(cache, { recursive: true, force: true });
}
