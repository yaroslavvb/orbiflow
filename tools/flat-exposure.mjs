// node tools/flat-exposure.mjs [docs/index.html] [--light] [--webkit] [--check]
// A slide or a turn, followed by a fling. Compare the moving picture under pressure to a densely sampled
// box on the *same* tier and path. The less expensive shutter must still cover each actual step.
import { pathToFileURL } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { pick, contextOf } from './lib/devices.mjs';
import { clockInit } from './perf/motion-naturalness.mjs';

const args = process.argv.slice(2);
const url = pathToFileURL(args.find(s => !s.startsWith('--')) || 'docs/index.html');
const views = [
  ['pixel-10', 2, 'k=4*2&print=pebbles&marks=0&v=-332.3750943_-309.7254261_0'],
  ['pixel-10', 2, 'k=*ii&chart=ring&print=scrolls&marks=0&v=121.3502903_0_0&eye=-2.531_-0.033_1_1.645'],
  ['laptop', 1, 'k=*ii&chart=ring&print=scrolls&marks=0'],
  ['laptop', 2, 'k=4*2&print=pebbles&marks=1'],
  ['pixel-9', 1, 'k=442&print=pebbles&marks=1'],
  ['pixel-10-frame', 1, 'k=22i&chart=ring&print=scrolls&marks=1'],
];
async function fling({ tier, dense, direction, touch }) {
  const a = window.orbiflow, clock = window.__gm, dt = 1000 / 60;
  for (let i = 0; i < 32; i++) await clock.step(dt);
  a.perf.tier(tier);
  if (dense) a.knobs.force({ 'chain.blurPasses': 2, 'chain.blurTaps': 12 });
  for (let i = 0; i < 8; i++) await clock.step(dt);
  const r = a.disc.canvas.getBoundingClientRect(), G = a.disc.euclidGeom(), ring = a.state().chart === 'ring';
  const canvas = document.querySelector('.chain-gl');
  const crop = document.createElement('canvas');
  crop.width = crop.height = Math.min(220, Math.floor(r.width * 0.4));
  const ctx = crop.getContext('2d', { willReadFrequently: true });
  function sample() {
    const w = canvas.width * 0.4, h = canvas.height * 0.4;
    ctx.drawImage(canvas, canvas.width * 0.3, canvas.height * (ring ? 0.05 : 0.3), w, h, 0, 0, crop.width, crop.height);
    const bytes = ctx.getImageData(0, 0, crop.width, crop.height).data;
    let green = '';
    for (let i = 1; i < bytes.length; i += 4) green += String.fromCharCode(bytes[i]);
    return btoa(green);
  }
  function send(type, i) {
    const d = (i - 4) * direction * 0.06 * r.width;
    const clientX = r.left + G.cx + (ring ? G.ringMid * Math.sin(d / G.ringMid) : d);
    const clientY = r.top + G.cy + (ring ? -G.ringMid * Math.cos(d / G.ringMid) : d * 0.21);
    const ev = new PointerEvent(type, {
      pointerId: 1, pointerType: touch ? 'touch' : 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1,
      isPrimary: true, clientX, clientY, bubbles: true, cancelable: true,
    });
    Object.defineProperty(ev, 'timeStamp', { value: performance.now() });
    a.disc.canvas.dispatchEvent(ev);
  }
  send('pointerdown', 0);
  let prev = a.model().st.view.slice();
  const frames = [];
  for (let i = 1; i <= 28; i++) {
    if (i <= 8) send('pointermove', i);
    if (i === 9) send('pointerup', 8);
    await clock.step(dt);
    const v = a.model().st.view.slice(), b = a.motion.blurInfo();
    const distance = ring
      ? Math.abs(v[2] - prev[2]) / G.ringKappa * G.ringMid * Math.exp((v[5] + 1.5) / G.ringKappa)
      : Math.hypot(v[2] - prev[2], v[5] - prev[5]) * a.disc.scaleE;
    if (i >= 4) frames.push({ distance, pose: [v[2], v[5]], moments: b.effectiveTaps, shutter: b.blurSteps,
      jitter: b.blurJitter, active: b.blurActive, passes: b.blurPasses, pixels: [7, 13, 23].includes(i) ? sample() : null });
    prev = v;
  }
  if (clock.errs.length) throw Error(clock.errs[0]);
  return { frames, dark: a.state().dark, path: a.disc.renderPath(), print: a.state().print, ring };
}

const pw = await loadPlaywright();
const browser = args.includes('--webkit') ? await pw.webkit.launch({ headless: true }) : await pw.chromium.launch({
  headless: true, executablePath: resolveChromeBin(), args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
try {
  for (const [id, tier, hash] of views) {
    const device = pick(id)[0];
    const measure = async dense => {
      const page = await browser.newPage(contextOf(device, { colorScheme: args.includes('--light') ? 'light' : 'dark' }));
      await page.addInitScript(clockInit);
      await page.goto(url + '#' + hash + (args.includes('--light') ? '&theme=light' : '') + (dense ? '&mblur=1' : ''));
      await page.waitForFunction(() => window.orbiflow?.state, null, { polling: 50 });
      const data = await page.evaluate(fling, { tier, dense, direction: tier === 1 ? -1 : 1, touch: device.touch });
      await page.close();
      return data;
    };
    const run = await measure(false), ref = await measure(true);
    let square = 0, count = 0, peak = 0, pitch = 0, min = 255, max = 0, sparse = 0;
    for (const [i, frame] of run.frames.entries()) {
      const other = ref.frames[i];
      if (String(frame.pose) !== String(other.pose)) throw Error('Unequal poses on ' + hash);
      peak = Math.max(peak, frame.distance);
      pitch = Math.max(pitch, frame.distance / frame.moments);
      if (!frame.active || frame.passes !== 2 || frame.shutter !== 1 || frame.jitter || !other.active || other.moments <= frame.moments) sparse++;
      if (!frame.pixels) continue;
      const a = Buffer.from(frame.pixels, 'base64'), b = Buffer.from(other.pixels, 'base64');
      for (let j = 0; j < a.length; j++) {
        min = Math.min(min, b[j]); max = Math.max(max, b[j]);
        square += (a[j] - b[j]) ** 2;
        count++;
      }
    }
    const rms = Math.sqrt(square / count);
    const release = run.frames[5].distance / run.frames[4].distance;
    const ok = release > 0.65 && release < 1.25 && sparse === 0 && pitch <= 1.35 && peak > 15 && rms < 2 && max - min > 20
      && run.dark === !args.includes('--light') && run.ring === hash.includes('chart=ring') && hash.includes('print=' + run.print) && run.path === ref.path;
    console.log(ok ? 'ok' : 'FAIL', id, hash.split('&')[0], run.print, run.path, 'tier', tier,
      'peak', peak.toFixed(2), 'px; widest pitch', pitch.toFixed(2), 'px; release', release.toFixed(2), 'sparse', sparse, 'frames; RMS', rms.toFixed(3));
    if (!ok && args.includes('--check')) process.exitCode = 1;
  }
} finally { await browser.close(); }
