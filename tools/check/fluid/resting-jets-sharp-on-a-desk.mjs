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
// (And since Sun 27 Dec 2026, in a section of its own, the strips of "Time + Color" that are two or three of the surface's own in one piece: they had the
// ink of one, and all strips a flow of 160 cells, so that ∞∞ with two colors, his longest view of Sat 26 Dec, was called blurry for as long as it stood.)
const DISCS = ['*488', 'oo', 'o22', '33333', '2345', '333*', 'of', 'iii', '2f*', 'oof'];
const FRIEZES = ['ix', '2*i', 'i*', '*22i', '*ii', 'ii', '22i'];
// (his two, a third along a glide, and four strips in one piece)
const LONG = [['ii', 'c2.1_t2.1'], ['*22i', 'c2.0.0.1_t2.0.0.r0'], ['ix', 't3.1'], ['ii', 't4.1']];

// (`more`: read so many times more, a third of a second apart, for the look of a picture is another at each moment of its period)
const rest = async (sig, charts, tc = '', more = 0) => {
  const { page, ctx } = await stepped('k=' + encodeURIComponent(sig) + '&print=jets' + (tc ? '&tc=' + tc : ''), 'laptop');
  try {
    return await page.evaluate(async ({ sig, charts, more }) => {
      const f = window.orbiflow, S = window.__step, out = [];
      for (const chart of charts) {
        if (chart && f.state().chart !== chart) { f.setChart(chart); await S.frames(20); }
        await S.frames(170); await S.breathe(6); await S.frames(30);
        f.fidelity.reset(); await S.frames(30);
        const grades = [f.fidelity.get()?.grade];
        for (let i = 0; i < more; i++) { await S.frames(20); grades.push(f.fidelity.get()?.grade); }
        const fd = f.fidelity.get() || {}, st = f.state();
        out.push({ sig, kind: st.kind, chart: st.chart, grade: fd.grade, worst: Number.isFinite(fd.worstPpt) ? +fd.worstPpt.toFixed(2) : null, window: !!fd.childActive, ink: fd.dyeRes, flow: f.fluid().simRes, sharp: grades.filter((g) => g === 'sharp').length / grades.length });
      }
      return out;
    }, { sig, charts, more });
  } finally { await ctx.close(); }
};

const say = (r) => `${r.sig} ${r.chart}: ${r.grade} at ${r.worst}${r.window ? ', window open' : ''}, ink ${r.ink}, flow ${r.flow}`;

section('his ask of Sat 19 Dec 2026 ("Look for holes in rendering quality"): on a desk the resting Jets are sharp wherever a finer grid or the finer window is at hand: the discs, the friezes and the plain sphere', async () => {
  const err0 = errors.length;
  const discs = [], friezes = [];
  for (const sig of DISCS) discs.push(...await rest(sig, ['disc']));
  for (const sig of FRIEZES) friezes.push(...await rest(sig, ['plane']));
  const plain = await rest('1', ['globe', 'lambert']);
  const kept = await rest('*642', ['disc']);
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

section('his longest view of Sat 26 Dec 2026, ∞∞ in the Jets with two colors half a period apart, which the page called blurry: a strip that "Time + Color" makes one piece of two, three or four rests on a desk with the flow of a wallpaper and ink for as many', async () => {
  const err0 = errors.length, long = [];
  for (const [sig, tc] of LONG) long.push(...(await rest(sig, ['plane'], tc, 18)).map((r) => ({ ...r, sig: `${sig} ${tc}` })));
  // (before: 1024 of ink and 160 of flow. 1.69, 1.27, 2.54 and 3.38 px to a texel, and by the look of the picture blurry in all but moments)
  // (four strips in one piece: by the grid. Its plumes are up in the four quarters of the picture by turns, and the page's own look at a picture whose
  //  middle is quiet calls it blurry now and then)
  ok(long.length === LONG.length && long.every((r, i) => r.kind === 'E' && r.chart === 'plane' && r.flow === 448 && r.worst < 1.4 && (i === 3 || r.sharp > 0.9)) && long.map((r) => r.ink).join() === '1536,1024,2048,2560',
    'no texel of its ink is wider than 1.4 px of the screen, and at nineteen moments of a period one after the other the page calls it sharp', long.map((r) => `${say(r)}, sharp at ${Math.round(19 * r.sharp)} of 19`).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);

// (Thu 31 Dec 2026, a line of the queue. Every wallpaper had 1,024 texels a side however many of its cells were one piece: 1.7 to 3.4 px of his laptop's screen to a texel here, "soft" and "blurry". All 214 assignments in his three windows: test/flat-ink.test.js)
const WALLPAPERS = [['*2222', 't2.0.1.0.0', 1536], ['xx', 't3.1.1', 2048], ['o', 't4.1.0', 2048], ['**', 't4.0.0.1', 2560], ['2222', 't2.r0.1.0', 1024]];
section('a wallpaper that "Time + Color" makes one piece of two, three or four of its cells rests on a desk with ink for as many texels as the picture shows of it, as a strip does; under a time reversal, whose picture is the film\'s, it has what it had', async () => {
  const err0 = errors.length, long = [];
  for (const [sig, tc] of WALLPAPERS) long.push(...(await rest(sig, ['plane'], tc)).map((r) => ({ ...r, sig: `${sig} ${tc}` })));
  ok(long.length === WALLPAPERS.length && long.every((r, i) => r.kind === 'E' && r.chart === 'plane' && !r.window && r.ink === WALLPAPERS[i][2]) && long.slice(0, 4).every((r) => r.grade === 'sharp' && r.worst < 1.4),
    'the four rest sharp, with no texel of their ink wider than 1.4 px of the screen', long.map(say).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
