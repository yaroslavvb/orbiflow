import { pick } from '../../lib/devices.mjs';
import { pictureOf } from '../../lib/stepped-page.mjs';
import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// His notes of 20 Dec 2026, 11:24 ("I think the log radial disk should replace the client disk") and of 17 Dec, 16:34
// ("just keep the band view; it's nicer."). The two views that he kept beside Poincaré's disc drew the Jets softer than
// it on a desk: from half its grid of ink, with the window of finer ink opening later, for the rules named the disc.
// And the band's window was a rectangle of Poincaré's disc, whose texels are three times as large at the sides of a wide
// picture as in its middle: there the finer window was the coarser of the two.
//
// Read by the page's own meter at rest, frame by frame, in the laptop's window: surfaces of small tiles, whose own ink is
// sharp with no window, and of large ones, which need it, up to ooo's thirty walls. Then the band's window is held
// against the picture without it: the same streams at the same places, in the strip's two ends as in its middle, on a
// wide pane and on a phone's high one, whose strip stands upright. (A window told on another chart than it is drawn on
// shows other ink there.) test/ink-by-view.test.js sweeps the catalogue on a card that draws nothing.
const SMALL = ['*642', '*2223', '*2233', '2*32'], LARGE = ['3333', 'oo', '33333', 'ooo'];

const rest = async (sig, charts) => {
  const { page, ctx } = await stepped('k=' + encodeURIComponent(sig) + '&print=jets', 'laptop');
  try {
    return await page.evaluate(async ({ sig, charts }) => {
      const f = window.orbiflow, S = window.__step, out = [];
      for (const chart of charts) {
        f.setChart(chart); await S.frames(20);
        await S.frames(170); await S.breathe(6); await S.frames(30);
        f.fidelity.reset(); await S.frames(30);
        const fd = f.fidelity.get() || {}, st = f.state();
        out.push({ sig, chart: st.chart, grade: fd.grade, px: +Math.max(fd.ppt || 0, ...Object.values(fd.regionPpt || {})).toFixed(2), window: !!fd.childActive, ink: fd.dyeRes });
      }
      return out;
    }, { sig, charts });
  } finally { await ctx.close(); }
};

/** The Jets of 3333 on the band at a device's size after three seconds, with the window of finer ink or without it: its light in cells of 24 px, and whether a window is shown. */
const light = async (device, query) => {
  const { ctx, page } = await steppedAt(pick(device)[0], 'k=3333&chart=band&print=jets', query);
  try {
    for (let i = 0; i < 9; i++) await page.evaluate(() => window.__step.frames(20));
    const shown = await page.evaluate(() => !!(window.orbiflow.fluid() || {}).hypZoomActive), g = await pictureOf(page), cell = 24, w = Math.floor(g.w / cell), h = Math.floor(g.h / cell), at = new Float64Array(w * h);
    for (let y = 0; y < h * cell; y++) for (let x = 0; x < w * cell; x++) { const i = 4 * (y * g.w + x); at[Math.floor(y / cell) * w + Math.floor(x / cell)] += (g.px[i] + g.px[i + 1] + g.px[i + 2]) / (3 * cell * cell); }
    return { shown, w, h, at };
  } finally { await ctx.close(); }
};
/** How alike two such pictures are in one part of them, along the longer side from `from` to `to` of its length: 1 the same, 0 nothing in common. */
const alike = (a, b, from, to) => {
  const pairs = [];
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) { const s = a.w >= a.h ? x / a.w : y / a.h; if (s >= from && s < to) pairs.push([a.at[y * a.w + x], b.at[y * a.w + x]]); }
  const mean = (i) => pairs.reduce((s, p) => s + p[i], 0) / pairs.length, ma = mean(0), mb = mean(1);
  let ab = 0, aa = 0, bb = 0;
  for (const [p, q] of pairs) { ab += (p - ma) * (q - mb); aa += (p - ma) ** 2; bb += (q - mb) ** 2; }
  return ab / Math.sqrt(Math.max(1e-9, aa * bb));
};

section('his notes of 17 and 20 Dec 2026 (the band is "nicer", and the log-radial disc in the place of Klein\'s): on a desk the resting Jets are as sharp in the two as in Poincaré\'s disc', async () => {
  const err0 = errors.length, small = [], large = [];
  for (const sig of SMALL) small.push(...await rest(sig, ['log', 'band']));
  for (const sig of LARGE) large.push(...await rest(sig, sig === 'ooo' ? ['band'] : ['log', 'band']));
  const say = (r) => `${r.sig} ${r.chart}: ${r.grade} at ${r.px} px${r.window ? ', window open' : ''}, ink ${r.ink}`;
  // (before: 512 texels, and each of the eight blurry, at 1.4 to 3.7 px to a texel)
  ok(small.length === 2 * SMALL.length && small.every((r) => r.grade === 'sharp' && r.px <= 1.65 && r.ink === 1024 && !r.window),
    'surfaces of small tiles are sharp in both views by the piece\'s own ink, 1,024 texels a side', small.map(say).join(' | '));
  // (before: blurry with their windows open, at 5.7 to 6.8 px to a texel on the band and 1.7 to 2.1 in the log-radial disc)
  ok(large.length === 2 * LARGE.length - 1 && large.every((r) => r.grade === 'sharp' && r.px <= 1.65 && r.window),
    'and those of large tiles with the window of finer ink over it', large.map(say).join(' | '));
  const seen = [];
  for (const device of ['laptop', 'pixel-10']) {
    const own = await light(device, 'opt=fluid.hypZoom:0'), fine = await light(device, '');
    seen.push({ device, shown: fine.shown && !own.shown, ends: [[0, 0.25], [0.25, 0.75], [0.75, 1]].map(([a, b]) => +alike(own, fine, a, b).toFixed(3)) });
  }
  ok(seen.every((r) => r.shown && r.ends.every((x) => x > 0.85)), 'the band\'s window shows the streams where the picture without it has them, in the two ends of the strip as in its middle, level and upright',
    seen.map((r) => `${r.device}: ${r.shown ? '' : 'no window; '}alike by ${r.ends.join(', ')}`).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 24);
