import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, open } from '../harness.mjs';
import { filmBeat } from '../helpers/turn-beat.mjs';
import { solvedAtOnce } from '../helpers/turn-film.mjs';

// His word, typed Tue 22 Dec 2026: "yes, bring the fix into the main app". Asked: the nozzles of the copies that run
// backwards flicker six times a second in the full app as they did in Orbiflow Mini, should the cure of Mini come here?
//
// What it was. A copy that runs backwards shows a film that keeps a picture of the fluid every sixth of a second, and
// between two of them each is carried along the flow to the film's time (src/fluid-turn-shaders.js, film). But ink
// comes out of a nozzle on the spot. So the earlier picture, carried on, left the nozzle empty, and the later one,
// carried back, put a ghost of it behind the nozzle: within every ten steps of the fluid each nozzle went half
// transparent and came back.
//
// What it is now. Where the two pictures disagree once they are carried and agree as they stand, they are shown as they
// stand. That is at a nozzle.
//
// The list (principle 0). What turns time round: mirrors, half turns, a slide and a glide of the plane; mirrors, a
// handle and a cusp of the hyperbolic plane; mirrors that move the colours too; since Thu 24 Dec 2026 a ball's quarter
// turns and mirrors, and a strip (his note of Tue 22 Dec, 20:23, on 432). What draws it: the piece alone, a zoom's flat
// window, its hyperbolic one and its round one. His laptop's size, his iPad's and his phone's, whose films are 832, 512 and
// 256 texels across a piece.
const p2 = (x) => (100 * x).toFixed(2) + ' %';

/**
 * The beat on some views, [what, device, address], the print stopped (the solve is asked for at once: left to the page's frames it takes a
 * minute and more on a busy machine). `most`: the share of the places in copies that run forwards that may beat, by the fluid's own motion.
 */
async function beatOn(views, words, most = () => 0.003) {
  const err0 = errors.length, bad = [], said = [];
  for (const [what, id, hash] of views) {
    const dev = pickDevices(id)[0], { ctx, page } = await open(contextOf(dev), hash + '&marks=0&paused=1', true, true);
    const r = await solvedAtOnce(page) ? await filmBeat(page) : null;
    const line = r ? `${what}, ${dev.name}: backwards ${p2(r.back.over)} of ${r.back.n} places beat by more than 10 of 255 (the strongest thousandth ${r.back.top.toFixed(1)}), forwards ${p2(r.forth.over)} of ${r.forth.n} (${r.forth.top.toFixed(1)})` : `${what}, ${dev.name}: no film to read`;
    said.push(line);
    // (measured on the build before: 0.4 to 4.5 % of the places, and as much as 0.8 % in the copies that run forwards,
    // which show the film under their own ink beside a wall. What is left on 23∞, 0.2 % both ways, is its fast ink)
    if (!(r && r.back.n > 5000 && r.forth.n > 5000 && r.back.over <= r.forth.over + 0.002 && r.back.over <= 0.003 && r.forth.over <= most(hash))) bad.push(line);
    await ctx.close();
  }
  ok(bad.length === 0, `the stopped Jets stepped through a period: the light of the copies that run backwards does not come and go with the pictures of their film, any more than that of the copies that run forwards; ${words}`,
    bad.length ? bad.join(' | ') : said.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}

section('his word of Tue 22 Dec 2026 ("yes, bring the fix into the main app"): the nozzles of the copies that run backwards do not flicker in the rhythm of their film; nothing there beats six times a second that does not in the copies that run forwards', () => beatOn([
  ['hyperbolic mirrors that move two colours, ∗642', 'laptop', 'k=*642&print=jets&tc=c2.0.0.1_t2.r0.0.1'],
  ['half turns of the plane, 2222', 'laptop', 'k=2222&print=jets&tc=t2.r0.r1.0'],
  ['a torus, one slide turning time round', 'laptop', 'k=o&print=jets&tc=t2.r0.r1'],
  ['glides, ××', 'laptop', 'k=xx&print=jets&tc=t2.r0.r1'],
  ['a hyperbolic handle, o2', 'laptop', 'k=o2&print=jets&tc=t2.r0'],
  ['a cusp, 23∞', 'laptop', 'k=23∞&print=jets&tc=t2.0.r0'],
  ['mirrors of the plane, ∗632', 'ipad-chrome', 'k=*632&print=jets&tc=g1_c2.0.0_t2.r0.0'],
  ['mirrors of the plane, ∗442, a zoom\'s flat window', 'ipad-chrome', 'k=*442&print=jets&tc=t4.r1.0.r2&z=3'],
  ['hyperbolic mirrors, ∗642', 'pixel-10', 'k=*642&print=jets&tc=t4.r1.0.r2'],
  ['hyperbolic mirrors, ∗642, a zoom\'s hyperbolic window', 'pixel-10', 'k=*642&print=jets&tc=t4.r1.0.r2&z=4'],
], 'in ten views, at his laptop\'s, his iPad\'s and his phone\'s size, of the piece alone and in a zoom\'s window'), 60);

// (a ball's fluid has eddies faster than the plane's: three places in a thousand of its forward copies beat by themselves at the laptop's size)
const HIS_432 = 'k=432&print=jets&tc=c2.1.0_t2.r0.0';
section('his word of Tue 22 Dec 2026 ("yes, bring the fix into the main app"), on the ball of his note of that evening, 20:23, and on a strip: the nozzles of 432, ∗532 and ∗∞∞ that run backwards do not flicker in the rhythm of their film', () => beatOn([
  ['his 432 on the globe', 'laptop', HIS_432],
  ['432 on the stereographic view, in its window', 'laptop', HIS_432 + '&chart=stereo&z=2'],
  ['his 432', 'pixel-10', HIS_432],
  ['∗532', 'laptop', 'k=*532&print=jets&tc=t2.r0.r0.r0'],
  ['a strip, ∗∞∞', 'laptop', 'k=*∞∞&print=jets&chart=plane&tc=t2.r0'],
], 'on 432 at two screens\' sizes and in its window, on ∗532 and on ∗∞∞', (hash) => (/k=\*∞∞/.test(hash) ? 0.003 : 0.006)), 60);
