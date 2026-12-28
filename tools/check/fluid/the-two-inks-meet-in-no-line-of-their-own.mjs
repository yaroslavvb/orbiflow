import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, open } from '../harness.mjs';
import { edgesOfItsOwn } from '../helpers/turn-edges.mjs';
import { solvedAtOnce } from '../helpers/turn-film.mjs';

// His report, typed Sun 27 Dec 2026, on the Jets of the strip ∗∞∞ whose two mirrors turn time round, with a picture of it: "here's another bad example … I can clearly see the boundary between forward
// and backward flows, it looks unnatural."
//
// What it was. Of the two inks at a place the stronger one was shown, and the one that was stronger round about had a start of eight times as much. So wherever the two neighbourhoods were alike there was a line, a few pixels
// wide, on whose one side the fluid's own ink stood and on whose other side the film's: a blue plume ended there and a green one began, though the fluid went straight on. The line went by jerks of its own, too.
//
// What it is now. The two inks mix, each by its own strength at the place itself (src/fluid-shaders-common.js, TURN_MEET_GLSL): they are two dyes in one fluid.
//
// The measure (turn-edges.mjs) sets the picture beside those of the one ink and of the other alone. The list (principle 0): what turns time round, mirrors of a strip, turns and mirrors of the plane, a quarter turn of
// the ball, mirrors and a cusp of the hyperbolic plane, a rosette; the piece alone and a zoom's three windows; his laptop's size, his iPad's and his phone's. His two views of that day first.
const HIS_STRIP = 'k=*∞∞&print=jets&tc=t2.r0.r0&v=0.2356915_0_0&z=2.087';
const HIS_432 = 'k=432&chart=peirce&print=jets&tc=t2.r0.0&v=-0.1675271_0.1375316_-0.0236082_0.9759418_-0.0354141_-0.1591706&z=4.625';

/** On some views, [what, device, address, most], the print stopped: how much of the picture has an edge that neither ink has; `most`: on so many of ten thousand places at the most. */
async function edgesOn(views, words) {
  const err0 = errors.length, bad = [], said = [];
  for (const [what, id, hash, most] of views) {
    const dev = pickDevices(id)[0], { ctx, page } = await open(contextOf(dev), hash + '&marks=0&paused=1', true, true), r = await solvedAtOnce(page) ? await edgesOfItsOwn(page) : null;
    const line = r ? `${what}, ${dev.name}: on ${r.seen.toFixed(1)} of ten thousand places in the mean of six moments (${r.most.toFixed(1)} at the worst of them${r.worst ? `, about ${r.worst}` : ''}), ${(100 * r.part).toFixed(2)} % of all steps; both inks on ${(100 * r.meet).toFixed(0)} % of the picture` : `${what}, ${dev.name}: no film to read`;
    said.push(line);
    // (each has a limit of its own, a few times what it has now: where many plumes of both kinds lie over each other a bright one's soft side is steeper in the mixture than by itself. With one ink cut off by the
    // other, planted, his 432 has 71 and his strip 9)
    if (!(r && r.meet > 0.005 && r.seen < most)) bad.push(line);
    await ctx.close();
  }
  ok(bad.length === 0, `the stopped Jets at six moments of their round: where the picture changes from one place to the next, one of the two inks does so by itself, and there is no line at which they meet; ${words}`,
    bad.length ? bad.join(' | ') : said.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}

section('his report of Sun 27 Dec 2026 ("I can clearly see the boundary between forward and backward flows, it looks unnatural"), in his view of the strip ∗∞∞ and on other flat pieces: the two inks meet in no line of their own', () => edgesOn([
  ['his view of the strip ∗∞∞', 'laptop', HIS_STRIP, 2],
  ['the strip ∗∞∞', 'pixel-10', 'k=*∞∞&print=jets&tc=t2.r0.r0', 1.5],
  ['mirrors of the plane, ∗442', 'ipad-chrome', 'k=*442&print=jets&tc=t2.0.0.r0', 0.6],
  ['turns of the plane, 442', 'laptop', 'k=442&print=jets&tc=t2.r0.0', 5],
], 'on four views of three pieces'), 60);

section('his report of Sun 27 Dec 2026 ("I can clearly see the boundary between forward and backward flows, it looks unnatural"), on the ball and the hyperbolic plane: the two inks meet in no line of their own', () => edgesOn([
  ['his view of 432', 'laptop', HIS_432, 20],
  ['hyperbolic mirrors, ∗642', 'laptop', 'k=*642&print=jets&tc=t2.r0.0.0', 3],
  ['a cusp, 23∞, under a zoom', 'ipad-chrome', 'k=23∞&print=jets&tc=t2.0.r0&z=3', 20],
  ['a rosette, ∗5•', 'laptop', 'k=*5•&print=jets&chart=plane&tc=t2.r0.r0', 5],
], 'on four kinds of piece, two of them in a zoom\'s window'), 60);
