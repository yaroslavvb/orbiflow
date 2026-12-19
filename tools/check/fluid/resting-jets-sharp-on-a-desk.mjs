import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// His typed ask of Sat 19 Dec 2026: "Look for holes in rendering quality and find ways to improve them".
//
// The page's own meter calls a resting picture of the Jets soft from 1.65 device pixels to a sample of ink
// (src/fidelity.js, SHARP_MAX). Swept over the whole catalogue in the laptop's window (469 views of 155 surfaces), 111
// of them rested soft and 131 blurry, and three rules left a view soft where a finer grid or the finer window was at
// hand and unused:
//   - a hyperbolic disc between 1.65 and 2.15: the window opened at 2.15 unless the ink grid was 512² (the case of one
//     earlier note). 18 of the 88 hyperbolic surfaces, ∗488 on his laptop that morning among them (episodes 32014-16).
//   - each of the seven friezes in the plane: 512² of ink where a wallpaper has 1024² (2.5 px to a sample).
//   - the sphere with no symmetry, 1: left on the small cube that every group's sphere had outgrown.
// Now a desk at the full level opens the disc's window where the meter begins to say soft, gives a frieze the
// wallpaper's grid, and the plain sphere the large cube (src/plan-fluid-render.js, src/plan-fluid.js,
// src/plan-fluid-sphere.js).
//
// Read by the page's own meter at rest, frame by frame, in the laptop's window. The class is swept in its three parts:
// discs of every family that rested soft (cone points, cusps, funnels, handles, mirrors), all seven friezes, and the
// plain sphere in the two charts that showed it; and a disc that was sharp already keeps its window shut.
const DISCS = ['*488', 'oo', 'o22', '33333', '2345', '333*', 'of', 'iii', '2f*', 'oof'];
const FRIEZES = ['ix', '2*i', 'i*', '*22i', '*ii', 'ii', '22i'];

const rest = async (sig, charts) => {
  const { page, ctx } = await stepped('k=' + encodeURIComponent(sig) + '&print=jets', 'laptop');
  try {
    return await page.evaluate(async ({ sig, charts }) => {
      const f = window.orbiflow, S = window.__step, out = [];
      for (const chart of charts) {
        if (chart && f.state().chart !== chart) { f.setChart(chart); await S.frames(20); }
        await S.frames(170); await S.breathe(6); await S.frames(30);
        f.fidelity.reset(); await S.frames(30);
        const fd = f.fidelity.get() || {}, st = f.state();
        out.push({ sig, kind: st.kind, chart: st.chart, grade: fd.grade, worst: Number.isFinite(fd.worstPpt) ? +fd.worstPpt.toFixed(2) : null, window: !!fd.childActive, ink: fd.dyeRes });
      }
      return out;
    }, { sig, charts });
  } finally { await ctx.close(); }
};

section('his ask of Sat 19 Dec 2026 ("Look for holes in rendering quality"): on a desk the resting Jets are sharp wherever a finer grid or the finer window is at hand: the discs, the friezes and the plain sphere', async () => {
  const err0 = errors.length;
  const discs = [], friezes = [];
  for (const sig of DISCS) discs.push(...await rest(sig, ['disc']));
  for (const sig of FRIEZES) friezes.push(...await rest(sig, ['plane']));
  const plain = await rest('1', ['globe', 'lambert']);
  const kept = await rest('*642', ['disc']);
  const say = (r) => `${r.sig} ${r.chart}: ${r.grade} at ${r.worst}${r.window ? ', window open' : ''}, ink ${r.ink}`;
  // (before: each of these rested soft, between 1.65 and 2.15, with the window shut)
  ok(discs.length === DISCS.length && discs.every((r) => r.kind === 'H' && r.chart === 'disc' && r.grade === 'sharp' && r.window),
    'each hyperbolic disc that rested soft now rests sharp, its finer window open', discs.map(say).join(' | '));
  // (before: 512² of ink, soft at 2.54)
  ok(friezes.length === FRIEZES.length && friezes.every((r) => r.kind === 'E' && r.chart === 'plane' && r.grade === 'sharp' && r.ink >= 1024),
    'each of the seven friezes rests sharp in the plane, on the wallpaper\'s grid', friezes.map(say).join(' | '));
  // (before: soft on the globe, blurry on Lambert's disc, on the cube of 512 a face)
  ok(plain.length === 2 && plain.every((r) => r.kind === 'S' && r.grade === 'sharp' && r.ink >= 1536),
    'the sphere with no symmetry rests sharp on the globe and on Lambert\'s disc, on the large cube', plain.map(say).join(' | '));
  ok(kept.length === 1 && kept[0].grade === 'sharp' && !kept[0].window,
    'and a disc that was sharp without a window keeps it shut', kept.map(say).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 200);
