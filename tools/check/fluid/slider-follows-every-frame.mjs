import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { scrubSliders } from '../helpers/slider-scrub.mjs';

// His note of Fri 18 Dec 2026, 10:09, twisting the cut of `o` under the Jets on the laptop: "the jets are moving nice,
// but they're jerky. Find a way to move this motion with less jerkiness". While a slider moved, the fluid's piece of
// the surface was made anew once in nine or ten frames, so the ink took the twist in steps of a sixth of a second while
// the lines around it took it every frame. A flat surface's piece is cheap to make and its ink is kept as it lies, so
// it now follows every frame (src/slider-pace.js).
//
// Read by the picture, with the print stopped so that nothing but the slider changes it: each frame of a slow scrub,
// the fluid's own canvas is compared with the frame before. The list is every flat surface that has a slider in sight
// under Decompose, each of its sliders, the Jets and the Fluid; `o`'s twist also at the iPad's and the phone's sizes.
// (The hyperbolic surfaces have sections of their own: slider-follows-on-a-hyperbolic-surface.mjs.)
const FLAT = ['o', '*2222', '22*', '**', 'xx', '*x', '22x'];

section('his note of Fri 18 Dec 2026, 10:09 ("the jets are moving nice, but they\'re jerky"): under a slider the ink of a flat surface takes its new shape on every frame, in even steps', async () => {
  const err0 = errors.length;
  const rows = [];
  const take = async (sig, print, id) => {
    const { page, ctx } = await stepped('k=' + encodeURIComponent(sig) + '&print=' + print + '&dec=1', id);
    try { return (await scrubSliders(page)).map((r) => ({ sig, print, at: id, ...r })); } finally { await ctx.close(); }
  };
  for (const sig of FLAT) for (const print of ['jets', 'fluid']) rows.push(...await take(sig, print, 'laptop'));
  for (const id of ['ipad-chrome', 'pixel-10']) rows.push(...await take('o', 'jets', id));
  const say = (r) => r.why ? `${r.sig} ${r.print} at ${r.at}: ${r.why}` : `${r.sig} ${r.print} ${r.id} at ${r.at}: ${r.changed} of 36 frames, a step ${r.mid} and at most ${r.most}`;
  ok(rows.length >= 2 * FLAT.length + 2 + 2 && rows.every((r) => !r.why && r.kind === 'E' && r.stood < 0.02),
    'each flat surface has its sliders in sight under Decompose, and the stopped print stands until one is moved', rows.map((r) => r.why ? say(r) : `${r.sig} ${r.print} ${r.id} at ${r.at}`).join(' | '));
  // (before: 4 or 5 of the 36, once in nine frames)
  ok(rows.every((r) => !r.why && r.changed >= 33),
    'on at least 33 of the 36 frames of a slow scrub the fluid\'s picture has changed', rows.map(say).join(' | '));
  // (before: each change was six frames' worth at once. Even steps: none more than two and a half times the middle one)
  ok(rows.every((r) => !r.why && r.changed >= 33 && r.most <= 2.5 * r.mid + 0.05),
    'and no frame changes it by more than two and a half times the middle frame\'s change', rows.map((r) => r.why ? say(r) : `${r.sig} ${r.print} ${r.id} at ${r.at}: ${r.most} against ${r.mid}`).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 45);
