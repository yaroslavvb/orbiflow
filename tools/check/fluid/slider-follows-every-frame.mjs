import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// His note of Fri 18 Dec 2026, 10:09, twisting the cut of `o` under the Jets on the laptop: "the jets are moving nice,
// but they're jerky. Find a way to move this motion with less jerkiness". While a slider moved, the fluid's piece of
// the surface was made anew once in nine or ten frames, so the ink took the twist in steps of a sixth of a second while
// the lines around it took it every frame. A flat surface's piece is cheap to make and its ink is kept as it lies, so
// it now follows every frame (src/slider-pace.js).
//
// Read by the picture, with the print stopped so that nothing but the slider changes it: each frame of a slow scrub,
// the fluid's own canvas is compared with the frame before. The list is every flat surface that has a slider in sight
// under Decompose, each of its sliders, the Jets and the Fluid; `o`'s twist also at the iPad's and the phone's sizes.
// (A hyperbolic piece keeps its six frames, since each rebuild samples its ink anew: it is read here and not judged.)
const FLAT = ['o', '*2222', '22*', '**', 'xx', '*x', '22x'];

const scrub = async (page) => page.evaluate(async () => {
  const f = window.orbiflow, S = window.__step;
  await S.frames(120);
  f.setPrintPaused(true); await S.frames(20);
  const fl = document.querySelector('#stage2 canvas.fluid-gl');
  if (!fl) return [{ why: 'no canvas of the fluid' }];
  const probe = document.createElement('canvas'); probe.width = 320; probe.height = 240;
  const px = probe.getContext('2d', { willReadFrequently: true });
  const read = () => { px.clearRect(0, 0, 320, 240); px.drawImage(fl, 0, 0, 320, 240); return Uint8ClampedArray.from(px.getImageData(0, 0, 320, 240).data); };
  // (how far two pictures are apart: the mean change of a channel of a pixel, of 255)
  const apart = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s / (a.length / 4) / 3; };
  const sliders = [...document.querySelectorAll('input[type=range]')].filter((el) => (el.offsetWidth || el.offsetHeight) && /^(len|tw)\d+$/.test(el.id));
  const out = [];
  for (const el of sliders) {
    const lo = Number(el.min), hi = Number(el.max), v0 = Number(el.value), step = ((hi - lo) / 400) * (v0 > (lo + hi) / 2 ? -1 : 1);
    await S.frames(12);
    let prev = read(), v = v0, stood = 0;
    // (at rest the stopped print's picture stands)
    for (let i = 0; i < 3; i++) { await S.frame(); const cur = read(); stood = Math.max(stood, apart(prev, cur)); prev = cur; }
    const sizes = []; let row = '';
    for (let i = 0; i < 36; i++) {
      v += step;
      await S.frame(() => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); });
      const cur = read(), d = apart(prev, cur); row += d > 0.02 ? '1' : '0'; if (d > 0.02) sizes.push(d); prev = cur;
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await S.frames(30);
    const sorted = sizes.slice().sort((a, b) => a - b), mid = sorted.length ? sorted[sorted.length >> 1] : 0;
    out.push({ id: el.id, kind: f.state().kind, print: f.state().print, row, changed: sizes.length, mid: +mid.toFixed(2), most: +(sorted[sorted.length - 1] || 0).toFixed(2), stood: +stood.toFixed(3), wait: f.fluid().sliderWait });
    el.value = String(v0); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); await S.frames(40);
  }
  return out.length ? out : [{ why: 'no slider in sight' }];
});

section('his note of Fri 18 Dec 2026, 10:09 ("the jets are moving nice, but they\'re jerky"): under a slider the ink of a flat surface takes its new shape on every frame, in even steps', async () => {
  const err0 = errors.length;
  const rows = [], hyp = [];
  const take = async (sig, print, id) => {
    const { page, ctx } = await stepped('k=' + encodeURIComponent(sig) + '&print=' + print + '&dec=1', id);
    try { return (await scrub(page)).map((r) => ({ sig, print, at: id, ...r })); } finally { await ctx.close(); }
  };
  for (const sig of FLAT) for (const print of ['jets', 'fluid']) rows.push(...await take(sig, print, 'laptop'));
  for (const id of ['ipad-chrome', 'pixel-10']) rows.push(...await take('o', 'jets', id));
  hyp.push(...await take('o2', 'jets', 'laptop'));
  const say = (r) => r.why ? `${r.sig} ${r.print} at ${r.at}: ${r.why}` : `${r.sig} ${r.print} ${r.id} at ${r.at}: ${r.changed} of 36 frames, a step ${r.mid} and at most ${r.most}`;
  ok(rows.length >= 2 * FLAT.length + 2 + 2 && rows.every((r) => !r.why && r.kind === 'E' && r.stood < 0.02),
    'each flat surface has its sliders in sight under Decompose, and the stopped print stands until one is moved', rows.map((r) => r.why ? say(r) : `${r.sig} ${r.print} ${r.id} at ${r.at}`).join(' | '));
  // (before: 4 or 5 of the 36, once in nine frames)
  ok(rows.every((r) => !r.why && r.changed >= 33),
    'on at least 33 of the 36 frames of a slow scrub the fluid\'s picture has changed', rows.map(say).join(' | '));
  // (before: each change was six frames' worth at once. Even steps: none more than two and a half times the middle one)
  ok(rows.every((r) => !r.why && r.changed >= 33 && r.most <= 2.5 * r.mid + 0.05),
    'and no frame changes it by more than two and a half times the middle frame\'s change', rows.map((r) => r.why ? say(r) : `${r.sig} ${r.print} ${r.id} at ${r.at}: ${r.most} against ${r.mid}`).join(' | '));
  ok(errors.length === err0, 'no error was logged' + (hyp.length ? ` (a hyperbolic piece, read and not judged: ${hyp.map((r) => r.why ? r.why : `${r.sig} ${r.id} ${r.changed} of 36`).join(', ')})` : ''),
    errors.slice(err0, err0 + 3).join(' | '));
}, 45);
