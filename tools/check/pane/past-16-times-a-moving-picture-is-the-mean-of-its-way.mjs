import { exposureWeights } from '../../../src/exposure.js';
import { stepDeepZoom } from '../../../src/hyp-deep-zoom.js';
import { inv, mul } from '../../../src/hyp.js';
import { genExp, genLog, so21StepToPSU } from '../../../src/vendor/motion/motion-60hz.js';
import { psuToSO21 } from '../../../src/vendor/psu.js';
import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- his question of Sat 26 Dec 2026, "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?" Past 16 times a hyperbolic picture has a camera of its own, and until Mon 28 Dec 2026 the painted prints
// had no shutter there at all: Voronoi of 2223 at 28 times stood sharp under a slide, 98 ghosts in 108 pictures by the page's own count, and under a zoom, 108. Here some even turns of the wheel are made, and the last picture is held
// against the mean, as light, of sharp pictures at the poses that it went through (chain-gl-deep.js; the Jets, fluid-display-hyp-shut.js). And a zoom by the rim goes through 16 times and back: no picture of it stands sharp.

/** In the page: the hand, and the sharp pictures along its way. */
function deepHand() {
  const S = window.__step, O = window.orbiflow, D = O.disc, K = window.__ink, H = (window.__deep = {}), st = () => O.model().st, geo = () => O.model().geo, mul = (A, B) => A.map((_, n) => { const i = (n / 3) | 0, j = n % 3; return A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]; });
  /** The light of the pane, a mean for each CSS pixel. */
  const read = () => {
    const k = Math.round(window.devicePixelRatio), G = K.grab(k), w = Math.floor(G.w / k), h = Math.floor(G.h / k), o = new Float32Array(3 * w * h);
    for (let y = 0; y < h * k; y++) for (let x = 0, i = 3 * y * G.w; x < w * k; x++) { const q = 3 * (((y / k) | 0) * w + ((x / k) | 0)); for (let c = 0; c < 3; c++, i++) o[q + c] += G.o[i] / (k * k); }
    return { w, h, o };
  };
  const wheel = (dx, dy, ctrlKey, at) => document.elementFromPoint(at.clientX, at.clientY).dispatchEvent(Object.defineProperty(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, ...at, deltaX: dx, deltaY: dy, deltaMode: 0, ctrlKey }), 'timeStamp', { value: performance.now() }));
  const over = (dx = 0, dy = 0) => { const r = document.getElementById('c2').getBoundingClientRect(), [x, y] = D.paneMiddle(); return { ax: x + dx, ay: y + dy, at: { clientX: r.left + x + dx, clientY: r.top + y + dy }, W: r.width, H: r.height }; };
  H.stand = async (hash, zoom) => {
    location.hash = hash; await S.breathe(); await S.frames(60); await S.breathe(); await S.made(); if (zoom) O.setZoom(zoom, true);
    const p = O.state().print; if (p === 'clocks' || p === 'scrolls') O.clocks(1.5); if (/^(jets|fields|waves)$/.test(p)) { O.setPrintPaused(false); await S.pictured(); await S.frames(110); O.setPrintPaused(true); }
    await S.frames(50); await S.breathe(); await S.made(); await S.frames(10); const s = O.state(); return `${s.sig} ${s.chart} ${s.print} at ${s.zoom >= 1000 ? s.zoom.toExponential(0) : Math.round(s.zoom)} times`;
  };
  let was = null, shown = null;
  /** Six even turns of the wheel: of a slide by (dx, dy) px, or a zoom about the place (260, 70) px beside the middle. What the last picture says of its exposure, and how the surface stood in the last three. */
  H.go = async (does, dx, dy) => {
    const log = () => D.deep().logZ, spot = does === 'zoom' ? over(260, 70) : over(), logs = [log()], stood = [];
    O.motion.set({ shutter: 2 }); await S.frames(4);
    for (let i = 0; i < 6; i++) { await S.frame(() => wheel(dx, dy, does === 'zoom', spot.at)); logs.push(log()); stood.push([st().view.slice(), st().root]); }
    // (the Waves and the Ripples have a renderer of their own, and the shutter that ran is its: pixel-shutter.js)
    shown = read(); const s = st(), { print } = O.state(), t = print === 'jets' ? O.fluid().flowTaps : null, b = /^(fields|waves)$/.test(print) ? O[print]().gl : D.blurInfo();
    was = { V: s.view.slice(), root: s.root, M: geo().M.map((m) => m.slice()), perm: s.colorPerm ? s.colorPerm.slice() : null, deep: D.deep() };
    return { steps: t ? t.steps : b.blurSteps || 1, by: [logs[6] - logs[5], logs[5] - logs[4]], stood: stood.slice(-3), deep: was.deep, ax: spot.ax, ay: spot.ay, W: spot.W, H: spot.H, R: D.RpxBase(), S: D.SBase() };
  };
  /** Beside the mean of the sharp pictures at the poses told, { G: the motion of the picture's frame, deep: its camera }: how far off it is and how far the sharp one, % of white, and how much more light it has, %; without the last `edge` px of the window. */
  H.beside = async (poses, share, edge) => {
    O.motion.set({ shutter: 0 }); await S.frames(45);
    const mean = new Float64Array(shown.o.length), at = async ({ G, deep }) => {
      if (deep) O.setZoom(Math.exp(deep.logZ), true); D.setDeep(deep || was.deep); const s = st(), g = geo();
      s.view = mul(G, was.V); s.root = was.root; if (was.perm) s.colorPerm = was.perm.slice(); g.M = was.M.map((m) => mul(G, m)); g._originRel = null;
      if (g.cam) { g.cam = [1, 0, 0, 0, 1, 0, 0, 0, 1]; g.camPrev = null; g.camEpoch = (g.camEpoch || 0) + 2; g._expectedView = s.view.slice(); g._expectedRoot = s.root; }
      await S.frame(() => wheel(1e-3, 0, false, over().at)); return read();
    };
    for (let i = 0; i < share.length; i++) { const { o } = await at(poses[i]); for (let q = 0; q < o.length; q++) mean[q] += share[i] * o[q]; }
    const sharp = await at({ G: [1, 0, 0, 0, 1, 0, 0, 0, 1], deep: was.deep }); O.motion.set({ shutter: 2 }); await S.frames(10);
    const off = (P) => { let e = 0, n = 0, l = 0, l0 = 0; for (let y = edge; y < P.h - edge; y++) for (let x = edge; x < P.w - edge; x++) for (let q = 3 * (y * P.w + x), c = 0; c < 3; c++, q++) { e += (P.o[q] - mean[q]) ** 2; l += P.o[q]; l0 += mean[q]; n++; } return [100 * Math.sqrt(e / n), 100 * (l / l0 - 1)]; };
    const [now, light] = off(shown), [none] = off(sharp); return { shown: now, light, sharp: none };
  };
  /** A zoom by the wheel, picture by picture, as far as `zoom`: how many pictures it was, and which of them stood sharp. */
  H.through = async (zoom) => {
    const spot = over(120, -60), bare = []; let n = 0; O.motion.set({ shutter: 2 });
    for (const way of [-1, 1]) for (let i = 0; i < 26; i++) {
      await S.frame(() => wheel(0, way * 3, true, spot.at)); const z = O.state().zoom, print = O.state().print; if (i < 3) continue;
      n++; if (print === 'jets' ? !O.fluid().flowTaps : !D.blurInfo().blurActive) bare.push(z.toFixed(1)); if (way < 0 && z > zoom) break;
    }
    await S.frames(50); return { n, bare, z: O.state().zoom };
  };
}

/** How the picture stood `t` steps before: a slide's by how the surface stood in the last three pictures, a zoom's by the camera's own step about the place under the hand; along the last step, and past that along the one before. */
function poseOf(does, { by, deep, W, H, ax, ay, R, S, stood: [[two], [one], [now]] }, t) {
  const [last, before] = [Math.min(t, 1), Math.max(0, t - 1)];
  if (does === 'zoom') { const to = stepDeepZoom(deep, W, H, -last * by[0] - before * by[1], ax, ay, R, S, true); return { deep: to.deep, G: inv(to.S_picToOld) }; }
  const back = (from, to, part) => psuToSO21(genExp(genLog(so21StepToPSU(mul(from, inv(to))), 1), part));
  return { G: mul(back(two, one, before), back(one, now, last)) };
}

section('past 16 times a moving picture is the mean of the sharp ones that it went through: under a slide, a flick and a zoom, in every print and on every chart ("I thought there was a shared way of doing motion blur, or why do I keep finding new cases?")', async () => {
  const err0 = errors.length, seen = [], away = [], n1 = (v) => v.toFixed(1), N = 16, IN = 'z=12&pan=8_3', RIM = 'z=12&pan=11.6_0.5', FAR = 'z=12&pan=11.9988_0', rest = '&marks=0&dec=0&theme=dark';
  const { ctx, page } = await stepped(`k=3333&chart=disc&print=quotient${rest}`, 'ipad-chrome');
  for (let i = 0; i < 200 && !(await page.evaluate(async () => { await window.__step.frames(2); await window.__step.breathe(); return window.orbiflow.disc.hasChainGL(); })); i++) await new Promise((r) => setTimeout(r, 50));
  await page.evaluate(deepHand);
  for (const [hash, zoom, does, px] of [
    [`k=2223&chart=disc&print=chain&${IN}`, 28, 'slide', 14], [`k=2223&chart=disc&print=chain&${IN}`, 28, 'zoom', -4], [`k=3333&chart=disc&print=weave&${RIM}`, 28, 'zoom', 4], [`k=3333&chart=disc&print=quotient&${RIM}`, 28, 'slide', 220],
    [`k=3333&chart=klein&print=weave&${RIM}`, 28, 'slide', 14], [`k=3333&chart=klein&print=quotient&${RIM}`, 28, 'zoom', -4], ['k=3333&chart=uhp&print=weave&z=8', 28, 'slide', 14], ['k=2224&chart=uhp&print=quotient&z=8', 28, 'zoom', 4],
    ['k=2224&chart=band&print=quotient&z=8', 28, 'slide', 14], ['k=2224&chart=band&print=quotient&z=8', 28, 'zoom', -4], [`k=3333&chart=disc&print=clocks&${RIM}`, 28, 'zoom', 4], [`k=*642&chart=disc&print=pebbles&${FAR}`, 1e4, 'slide', 14], [`k=3333&chart=disc&print=kagome&${FAR}`, 1e4, 'zoom', 4],
    [`k=2224&chart=disc&print=jets&${RIM}`, 28, 'zoom', -4],
    // (the Waves, where the soft end of their exposure sets in, and with the whole of it: pixel-shutter.js. In the half plane with the whole of it alone: so near the Pool's calm water is next to even, and 14 px of it are 0.4 % away from their own mean, a step or two of the 255)
    [`k=3333&chart=disc&print=fields&${RIM}`, 28, 'slide', 14], [`k=3333&chart=disc&print=fields&${RIM}`, 28, 'slide', 40], [`k=3333&chart=klein&print=fields&${RIM}`, 28, 'zoom', -4], ['k=3333&chart=uhp&print=fields&z=8', 28, 'slide', 40],
  ]) {
    const a = Math.PI / 6, way = does === 'zoom' ? [does, 0, px] : [does, -px * Math.cos(a), px * Math.sin(a)], stand = () => page.evaluate((a) => window.__deep.stand(...a), [hash + rest, zoom]), go = () => page.evaluate((a) => window.__deep.go(...a), way);
    // (a flick is averaged from the pictures before it too, by a program that the first of them asks for: chain-gl-kept.js. It comes under that very hand, in the fifth picture or the sixth, and the first picture that is made with it has none before it: 3.6 of 9.6 off. So the hand has gone that way once)
    if (px > 100) { await stand(); await go(); }
    const is = await stand(), r = await go(), share = Array.from(exposureWeights(N, r.steps - 1));
    const poses = share.map((_, i) => poseOf(does, r, ((i + 0.5) / N) * r.steps));
    if (new Set(r.stood.map(([, root]) => root)).size > 1) { away.push(`${is}: the picture went over to another tile`); continue; }
    // (at the window's edge a picture has nothing of what comes in there. The Waves' own canvas goes no farther than the window, so of a fast slide that is as much as the exposure is long)
    const edge = /fields/.test(hash) && does === 'slide' ? Math.max(24, Math.ceil(r.steps * px)) : 24, got = await page.evaluate((a) => window.__deep.beside(...a), [poses, share, edge]), line = `${is}, ${does === 'zoom' ? `a zoom by ${n1(100 * r.by[0])} %` : `a slide by ${px} px`}: ${n1(got.shown)} of ${n1(got.sharp)}, light ${n1(got.light)} %`;
    seen.push(line); if (!(got.sharp > 0.4 && got.shown < 0.3 * got.sharp && Math.abs(got.light) < 3)) away.push(line);
  }
  ok(!away.length, 'the picture is three times as near to the mean of the sharp ones as a sharp one is, and has its light (off it, % of white)', `(${(away.length ? away : seen).join('; ')})`);
  const bare = [], told = [];
  for (const hash of [`k=3333&chart=disc&print=weave&${RIM}`, `k=3333&chart=klein&print=pebbles&${IN}`, 'k=3333&chart=uhp&print=quotient&z=12', 'k=3333&chart=band&print=scrolls&z=12', `k=2224&chart=disc&print=jets&${RIM}`, 'k=2224&chart=band&print=jets&z=12']) {
    const is = await page.evaluate((a) => window.__deep.stand(...a), [hash + rest, 0]), r = await page.evaluate(() => window.__deep.through(22)); told.push(`${is}: ${r.n} pictures`); if (r.bare.length || r.n < 20) bare.push(`${is}: ${r.bare.length} of ${r.n} pictures stand sharp, at ${r.bare.join(', ')} times`);
  }
  ok(!bare.length, 'a zoom goes in through 16 times and out again, and no picture of it stands sharp', `(${(bare.length ? bare : told).join('; ')})`);
  await ctx.close();
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
