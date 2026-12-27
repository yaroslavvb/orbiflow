// node tools/globe-detail.mjs [index.html] [--device=laptop,ipad-chrome] [--all | --figures | --jets] [--light] [--check]
// n-1208-142309, n-1207-094703. Measure the picture on the moving frame,
// not shot(), which deliberately restores a sharp picture. Compare with
// the same poses at the same rate with only the shutter turned off.
import { pathToFileURL } from 'node:url';
import { mulSO3, rodriguesSO3, sphereDeltaOmega } from '../src/sphere-shutter.js';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { contextOf, pick } from './lib/devices.mjs';
import { clockInit } from './perf/motion-naturalness.mjs';
import { cardAtOnce } from './lib/pane-ready.mjs';

const args = process.argv.slice(2);
const url = pathToFileURL(args.find(s => !s.startsWith('--')) || 'docs/index.html');
const devices = pick(args.find(s => s.startsWith('--device='))?.slice(9) || 'laptop');
// n-1208-134935, 140138, 134704, n-1212-164447. A second orientation of
// the same ink, a much sparser globe, then the fastest turn with marks.
const figures = [
  'k=*432&print=chain&marks=0&v=-0.2234252_0.811147_-0.1351615_0.5233098&eye=3.05_0.553_1_2.663',
  'k=*432&print=chain&marks=0&eye=-0.625_-0.567_1_0.727',
  'k=222&print=scrolls&marks=0&eye=0.24_0.368_1_-0.077',
  'k=532&print=scrolls&v=-0.1816217_0.1725413_-0.0105662_0.9680555&eye=-0.443_0.316_1_0.468&rate=16',
  'k=*532&print=clocks&rate=16',
];
// n-1208-131814 and n-1212-171156. Same dye and pose at ordinary
// speed and a fast sweep on sparse and dense mirrored groups.
const jets = [
  'k=2*2&print=jets&v=0.4269592_-0.4733074_0.6760642_0.3696258',
  'k=*532&print=jets&v=0.6012411_-0.6331665_-0.1347401_0.4684597&eye=-0.443_0.316_1_0.468',
].flatMap(h => [h, h + '&rate=16']);
const views = args.includes('--jets') ? jets : args.includes('--figures') ? figures : [
  'k=*532&print=chain&marks=0',
  'k=532&print=chain&marks=0',
  'k=*225&print=jets&eye=-0.232_-0.909_1_-0.074',
  'k=237&p=012&c=&print=pebbles&marks=0&v=0_1.9676485491_0.3900257897_1.2108303249&eye=-0.151_-0.788_0.827_0.344',
];
if (args.includes('--all')) views.push(...figures, ...jets, 'k=*532&print=jets', 'k=*432&print=pebbles', 'k=442&print=chain',
  'k=*225&print=jets&chart=peirce', 'k=*532&print=chain&rate=0.25');

async function measure(open) {
  const app = window.orbiflow, clock = window.__gm, dt = 1000 / 60;
  const frames = async n => { for (let i = 0; i < n; i++) await clock.step(dt); };
  await frames(15);
  if (!open) app.motion.set({ shutter: 0 });
  await frames(65);
  const gl = clock.gls.reduce((a, b) => a.canvas.width * a.canvas.height > b.canvas.width * b.canvas.height ? a : b);
  // Clocks and Scrolls put their exposure on another canvas. The sharp
  // control uses two transparent layers over the stage's ground instead.
  const clocks = app.clocks().on, sharp = document.querySelector('#clocks');
  const source = () => clocks ? document.querySelector('.clocks-gl:not([hidden])') || sharp : gl.canvas;
  const { width, height } = source();
  const n = clocks ? Math.floor(0.6 * Math.min(width, height)) : Math.min(384, width, height);
  const c = document.createElement('canvas');
  let ground = 'transparent';
  for (let el = sharp; clocks && el; el = el.parentElement) {
    const bg = getComputedStyle(el).backgroundColor;
    if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') { ground = bg; break; }
  }
  c.width = c.height = n;
  const ctx = c.getContext('2d', { willReadFrequently: true }), y = new Float32Array(n * n);
  // At native backing resolution: curvature of edges divided by their
  // contrast. Use the central crop so a sharp limb cannot mask soft ink.
  let curvature = 0, contrast = 0, exposed = 0, step = 0;
  app.sync.reset();
  for (let k = 0; k < 6; k++) {
    await frames(15);
    ctx.clearRect(0, 0, n, n);
    const paint = layer => ctx.drawImage(layer, (layer.width - n) >> 1, (layer.height - n) >> 1, n, n, 0, 0, n, n);
    const picture = source();
    if (picture === sharp) {
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, n, n);
      paint(sharp);
      paint(document.querySelector('#c2'));
    } else paint(picture);
    const p = ctx.getImageData(0, 0, n, n).data;
    for (let i = 0; i < y.length; i++) y[i] = 0.30 * p[4 * i] + 0.59 * p[4 * i + 1] + 0.11 * p[4 * i + 2];
    for (let row = 1; row < n - 1; row++) for (let x = 1; x < n - 1; x++) {
      const i = row * n + x;
      contrast += Math.hypot(y[i + 1] - y[i - 1], y[i + n] - y[i - n]);
      curvature += Math.hypot(y[i + 1] + y[i - 1] - 2 * y[i], y[i + n] + y[i - n] - 2 * y[i]);
    }
    step += app.fidelity.get().ghost.stepPx / 6;
    if (clocks ? picture !== sharp : app.motion.get().lastBlur) exposed++;
  }
  if (!app.play() || !contrast || clock.errs.length) throw Error('Missing moving image ' + clock.errs);
  const { sig, print, chart } = app.state(), { grade, ppt } = app.fidelity.get();
  const { mark, skips } = app.sync.get(), { blurPasses, effectiveTaps, marksInTex } = app.motion.blurInfo();
  const fluid = print === 'jets' ? app.fluid() : null;
  const flow = fluid?.flowTaps;
  const pose = app.play().done;
  // Small motions can fall below the ghost meter's threshold. On these
  // constant-speed globe orbits Play gives the actual angle of a step.
  const turnPx = chart === 'globe' ? app.disc.sphereGeom().Rpx * Math.abs(app.play().v) / 60 : null;
  await clock.step(2 * dt);
  await frames(8);
  return { sig, print, chart, grade, ppt, exposed, step, detail: curvature / contrast,
    pose, turnPx, blurPasses: flow?.passes ?? blurPasses, effectiveTaps: flow?.effective ?? effectiveTaps,
    samples: flow?.total, dye: fluid?.sphereDyeFaceRes, steps: fluid?.stepCount, marksInTex, width, height, face: mark.face, skips, afterGap: app.sync.get().skips };
}

// Sharpness alone rewards aliases. On unmarked rigid globes reconstruct
// a frame from 24 *sharp* pictures between two real poses. Neither tap
// count nor sample order comes from the implementation under test.
async function shutterError(page) {
  const { before, now, radius } = await page.evaluate(async () => {
    const chain = window.orbiflow.disc.getChainGL(), render = chain.renderSphere;
    const views = [];
    chain.renderSphere = args => { views.push(args); return render.call(chain, args); };
    for (let i = 0; i < 2; i++) await window.__gm.step(1000 / 60);
    chain.renderSphere = render;
    const current = views.at(-1);
    window.__gm.sharp = viewS => chain.renderSphere({ ...current, viewS, motion: null });
    return { before: views.at(-2).viewS, now: current.viewS, radius: current.Rpx };
  });
  const turn = sphereDeltaOmega(before, now, 1);
  // The shutter eases in over the first 0.75 to 2.5 CSS px of travel.
  const r = Math.min(1, Math.max(0, (turn.radPerSec * radius - 0.75) / 1.75));
  const poses = Array.from({ length: 24 }, (_, i) => {
    const t = -(i + 0.5) * r * r * (3 - 2 * r) / 24;
    return mulSO3(rodriguesSO3(turn.wx * t, turn.wy * t, turn.wz * t), now);
  });
  return page.evaluate(poses => {
    const gl = window.__gm.gls.find(g => g.canvas.matches('.chain-gl'));
    const n = Math.min(512, gl.canvas.width, gl.canvas.height);
    const read = () => {
      const p = new Uint8Array(n * n * 4);
      gl.readPixels((gl.canvas.width - n) >> 1, (gl.canvas.height - n) >> 1, n, n, gl.RGBA, gl.UNSIGNED_BYTE, p);
      return p;
    };
    const shown = read(), linear = new Float32Array(shown.length);
    const light = Array.from({ length: 256 }, (_, j) => j <= 10 ? j / (255 * 12.92) : ((j / 255 + 0.055) / 1.055) ** 2.4);
    for (const view of poses) {
      if (!window.__gm.sharp(view)) throw Error('Missing sharp reference');
      const p = read();
      for (let j = 0; j < p.length; j++) linear[j] += light[p[j]] / poses.length;
    }
    let squared = 0;
    for (let j = 0; j < linear.length; j++) if (j % 4 !== 3) {
      const x = linear[j], y = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
      squared += (255 * y - shown[j]) ** 2;
    }
    return Math.sqrt(squared / (3 * n * n));
  }, poses);
}

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: resolveChromeBin(), args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  for (const dev of devices) for (const hash of views) {
    const pass = async open => {
      const page = await browser.newPage(contextOf(dev, { colorScheme: args.includes('--light') ? 'light' : 'dark' }));
      try {
        await page.addInitScript(cardAtOnce);
        await page.addInitScript(clockInit);
        await page.goto(url + '#' + hash + '&play=1');
        const result = await page.evaluate(measure, open);
        if (open && args.includes('--check') && result.print === 'chain' && result.chart === 'globe' && hash.includes('marks=0')) {
          result.rms8 = await shutterError(page);
        }
        return result;
      } finally { await page.close(); }
    };
    const shown = await pass(true), control = await pass(false);
    if (control.exposed || shown.steps !== control.steps || Math.abs(shown.step - control.step) > 0.05 || Math.abs(shown.pose - control.pose) > 1e-8 ||
        shown.width !== control.width || shown.height !== control.height) throw Error('Unmatched control for ' + hash);
    console.log(dev.id, hash, JSON.stringify({ ...shown, control: control.grade, retained: shown.detail / control.detail }));
    if (args.includes('--check') && jets.includes(hash)) {
      const direct = shown.turnPx <= 6;
      // Check what was actually drawn. An unchanged Play path and a
      // matching dye clock are necessary to interpret the detail ratio.
      if (shown.exposed !== 6 || !(shown.dye > 0) || shown.dye !== control.dye ||
          shown.blurPasses !== (direct ? 1 : 2) || !(shown.samples <= (direct ? 8 : 19)) ||
          !(shown.effectiveTaps >= shown.turnPx / (direct ? 0.75 : 1))) {
        throw Error('Unexpected globe shutter or dye resolution for ' + hash);
      }
    }
    if (args.includes('--check') && figures.includes(hash)) {
      const direct = shown.print === 'chain', active = shown.turnPx >= (direct ? 0.75 : 1.5);
      if (shown.exposed !== (active ? 6 : 0)) throw Error('Unexpected shutter state for ' + hash);
      if (direct && (shown.blurPasses !== 1 || shown.effectiveTaps > 24 || !(shown.rms8 < 1))) {
        throw Error('Expected one native pass within one RGB level RMS for ' + hash);
      }
      if (hash.includes('rate=16') && (!shown.marksInTex || !(shown.effectiveTaps >= shown.turnPx))) {
        throw Error('Missing marks or sparse exposure on a fast turn for ' + hash);
      }
    }
  }
} finally { await browser.close(); }
