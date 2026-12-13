// node tools/voronoi-play.mjs [index.html] [--all] [--device=ipad-chrome,pixel-10] [--measure]
// n-1208-141348 and n-1212-161847. Read the live framebuffer, never shot()
// (which deliberately restores the sharp picture). Use a virtual clock to
// separate discontinuities of the drawing from late frames on the host.
import { pathToFileURL } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { pick, contextOf } from './lib/devices.mjs';
import { clockInit } from './perf/motion-naturalness.mjs';
import { makeModel } from '../src/model.js';
import { CHARTS } from '../src/chart.js';
import { sphereChartsFor, sphereSubtype } from '../src/sphere-chart.js';
import { euclidChartsFor, euclidSubtype } from '../src/euclid-chart.js';

const disc = 'k=3333&p=01a.a23&c=2.63392_0_0&print=chain&marks=0&eye=-0.625_-0.567_1_0.727&play=1';
const plane = 'k=442&print=chain&marks=0&v=-25.1695789_-26.2811621_0&eye=-1.708_0.032_1_-0.41&rate=16&dir=315&play=1';
const args = process.argv.slice(2);
const url = pathToFileURL(args.find(s => !s.startsWith('--')) || 'docs/index.html');
const devices = pick(args.find(s => s.startsWith('--device='))?.slice(9) || 'ipad-chrome');
const cases = new Set([disc, plane, disc + '&rate=16']);
if (args.includes('--all')) {
  for (const key of ['3333', '*237', '442', '2222', 'ii', '*432', '3x']) {
    const m = makeModel(key);
    const charts = m.kind === 'H' ? CHARTS : m.kind === 'E'
      ? euclidChartsFor(euclidSubtype(m)) : sphereChartsFor(sphereSubtype(m));
    for (const chart of charts) cases.add('k=' + key + '&print=chain&play=1&rate=4&chart=' + chart);
  }
}

async function measure({ movingPlane, reduce }) {
  const app = window.orbiflow, clock = window.__gm;
  const frame = () => clock.step(1000 / 60);
  for (let i = 0; i < 36; i++) await frame();
  if (reduce && !app.play()) {
    document.getElementById('go2').click();
    for (let i = 0; i < 24; i++) await frame();
  }
  const gl = clock.gls.find(g => g.canvas.width > 500 && getComputedStyle(g.canvas).visibility === 'visible');
  if (!gl || app.state().print !== 'chain') throw Error('Voronoi did not render');
  if (!app.play() && reduce) {
    return { sig: app.state().sig, fail: app.motion.blurInfo().blurActive ? ['extra exposure'] : [] };
  }
  if (!app.play()) throw Error('Play did not start on ' + app.state().address);
  const { width, height } = gl.canvas;
  const N = 384, canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const snap = () => {
    ctx.clearRect(0, 0, N, N);
    ctx.drawImage(gl.canvas, 0, 0, N, N);
    return ctx.getImageData(0, 0, N, N).data;
  };
  function delta(a, b) {
    let d = 0;
    for (let i = 0; i < a.length; i += 4) {
      for (let j = 0; j < 3; j++) d += Math.abs(a[i + j] - b[i + j]);
    }
    return d / (3 * N * N);
  }
  const report = {}, fail = [];
  if (movingPlane) {
    // Follow the same surface points through the exact diagonal step of
    // episode 13133. Bilinear prediction avoids a bias at fractional pixels.
    const size = Math.min(width, height, 640);
    const step = app.disc.scaleE * app.play().v / (60 * Math.SQRT2) * Math.min(2, devicePixelRatio);
    const n = Math.floor(step), a = step - n;
    const prev = new Uint8Array(size * size * 4), cur = new Uint8Array(prev.length);
    const read = buf => gl.readPixels((width - size) >> 1, (height - size) >> 1, size, size, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    function error() {
      let sum = 0, count = 0;
      for (let y = 0; y + n + 1 < size; y += 5) for (let x = n + 1; x < size; x += 5) {
        const k = 4 * (x + size * y), j = k + 4 * (size - 1) * n;
        for (let i = j; i < j + 3; i++) {
          const pred = (1 - a) ** 2 * prev[i] + a * (1 - a) * (prev[i - 4] + prev[i + size * 4])
            + a * a * prev[i + size * 4 - 4];
          sum += Math.abs(cur[k + i - j] - pred);
          count++;
        }
      }
      return sum / count;
    }
    read(prev);
    let worst = 0;
    for (let i = 0; i < 160; i++) {
      await frame();
      read(cur);
      worst = Math.max(worst, error());
      prev.set(cur);
    }
    // Only displacement along the heading can earn another lap. These
    // 160 frames cover less than the 32-unit re-centring limit.
    if (app.play().laps > 0) fail.push('phantom lap');
    const lod = app.disc.lodState();
    if (lod.renderPath === 'domain-gl' && lod.scale === 1 && lod.reduced) fail.push('false reduced quality');
    report.trackingError = +worst.toFixed(3);
    report.pops = app.fidelity.get().pops;
    if (worst > 1) fail.push('jump during the pan');
    if (report.pops) fail.push('motion registered as a pop');
    // The same comparison must reject a missing frame of ink.
    cur.fill(0);
    if (error() < 10) fail.push('missed a blank frame');
  }
  const before = app.state(), blurred = app.motion.blurInfo().blurActive;
  // Stopping can canonicalize the tile in the address. Compare the
  // recorded camera transform, which is independent of that choice.
  const pose = () => before.kind === 'H' ? app.gone().join(',') : new URLSearchParams(app.state().address).get('v');
  const camera = pose();
  const start = snap();
  let last = start, peak = 0;
  document.getElementById('go2').click();
  for (let i = 0; i < 18; i++) {
    await frame();
    const next = snap();
    peak = Math.max(peak, delta(last, next));
    last = next;
    if (app.play() || pose() !== camera) fail.push('camera moved after pause');
    if (reduce && app.motion.blurInfo().blurActive) fail.push('extra exposure under reduced motion');
  }
  const change = delta(start, last);
  report.change = +change.toFixed(3);
  report.biggestStep = +peak.toFixed(3);
  if (blurred && !reduce && change > 0.75 && peak > 0.7 * change) fail.push('abrupt sharpening');
  if (app.motion.blurInfo().blurActive) fail.push('never settled');
  if (movingPlane) {
    // Check the real GPU pixel probe too. Restart Play and remove a large
    // strip of ink from exactly one sampled frame. A muted detector fails.
    document.getElementById('go2').click();
    for (let i = 0; i < 95; i++) await frame();
    const pops = app.fidelity.get().pops, kick = app.disc.kickGlProbe;
    let issued = false;
    app.disc.kickGlProbe = meta => {
      const clear = gl.getParameter(gl.COLOR_CLEAR_VALUE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, Math.floor(width * 0.65), height);
      gl.clearColor(.09, .13, .12, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(...clear);
      issued = true;
      return kick(meta);
    };
    for (let i = 0; i < 50 && !issued; i++) await frame();
    app.disc.kickGlProbe = kick;
    for (let i = 0; i < 7; i++) await frame();
    report.detected = app.fidelity.get().pops > pops;
    if (!issued || !report.detected) fail.push('meter missed the lost ink');
  }
  if (clock.errs.length) fail.push(clock.errs[0]);
  return { chart: before.chart, sig: before.sig, ...report, fail: [...new Set(fail)] };
}

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
let count = 0, failed = 0;
try {
  for (const device of devices) for (const hash of cases) for (const reduce of hash === disc ? [false, true] : [false]) {
    const page = await browser.newPage({ ...contextOf(device), reducedMotion: reduce ? 'reduce' : 'no-preference' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(clockInit);
    await page.goto(url.href + '#' + hash);
    await page.waitForFunction(() => window.orbiflow?.state, null, { polling: 50 });
    const result = await page.evaluate(measure, { movingPlane: hash === plane, reduce });
    result.fail.push(...errors);
    console.log(device.id, reduce ? 'reduced' : 'regular', JSON.stringify(result));
    count++;
    if (result.fail.length) failed++;
    await page.close();
  }
} finally { await browser.close(); }
console.log(count, 'views,', failed, 'failures');
if (failed && !args.includes('--measure')) process.exitCode = 1;
